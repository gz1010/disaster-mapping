"""fire3d.http.trim_cache / cache_status and ``cli cache`` (brief 7, PLAN-7 3.3, F13): the download caches trim
themselves to a cap, oldest written first, and nothing outside the four trimmed folders is ever touched."""

from __future__ import annotations

import logging
import os
import time
from pathlib import Path

import httpx
import pytest

from fire3d import cli, config
from fire3d import http as fhttp

KB = 1024
OLD = time.time() - 30 * 86400          # 30 days ago


def _put(path: Path, size: int, age_s: float) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(b"x" * size)
    t = time.time() - age_s
    os.utime(path, (t, t))
    return path


def _pair(root: Path, key: str, size: int, age_s: float, json_age_s: float | None = None) -> tuple[Path, Path]:
    d = root / "http" / key[:2]
    return (_put(d / f"{key}.bin", size, age_s),
            _put(d / f"{key}.json", 100, age_s if json_age_s is None else json_age_s))


@pytest.fixture
def cache(tmp_data_dir) -> Path:
    root = Path(config.CACHE_DIR)
    root.mkdir(parents=True, exist_ok=True)
    fhttp.reset_trim_gate()
    return root


@pytest.fixture
def untouched(cache: Path) -> list[Path]:
    """Files that must survive every trim, older than everything else."""
    return [
        _put(cache / "firms" / "viirs_2025.csv", 300 * KB, 90 * 86400),
        _put(cache / "floods" / "gauges" / "a.json", 200 * KB, 90 * 86400),
        _put(cache / "open_meteo_usage.json", 1 * KB, 90 * 86400),
        _put(cache / "extras" / "other" / "w.bin", 200 * KB, 90 * 86400),
        _put(cache / "gsi" / "series.json", 50 * KB, 90 * 86400),
    ]


def test_trim_order_target_and_untouched_folders(cache: Path, untouched: list[Path], caplog) -> None:
    caplog.set_level(logging.DEBUG)
    a = _pair(cache, "aa" + "0" * 62, 100 * KB, 5 * 86400)                  # oldest trimmed entry
    b = _put(cache / "opera" / "tile1.tif", 100 * KB, 4 * 86400)
    c = _put(cache / "sentinel" / "s2.tif", 100 * KB, 3 * 86400)
    d = _put(cache / "extras" / "sentinel2" / "chip.png", 100 * KB, 2 * 86400)
    e = _pair(cache, "bb" + "1" * 62, 100 * KB, 1 * 86400)                  # newest
    total = sum(p.stat().st_size for p in (*a, b, c, d, *e))
    assert total == 500 * KB + 200
    # cap 400 KB -> trim to 90 % (360 KB): the two oldest entries go (a pair counts as one entry)
    removed, freed = fhttp.trim_cache(400 * KB)
    assert (removed, freed) == (3, 200 * KB + 100)
    assert not any(p.exists() for p in (*a, b)) and all(p.exists() for p in (c, d, *e))
    assert all(p.exists() for p in untouched)
    assert fhttp.trim_cache(400 * KB) == (0, 0)                              # under the cap now: nothing to do
    # count-only logging: no file or folder names, no keys
    logged = "\n".join(r.getMessage() for r in caplog.records if r.name == fhttp.log.name)
    assert "cache trim: removed 3 files" in logged
    for s in ("opera", "sentinel", "tile1", ".bin", ".json", "aa000", str(cache)):
        assert s not in logged


def test_ten_minute_rule_and_pairs_go_together(cache: Path, untouched: list[Path]) -> None:
    old = _pair(cache, "cc" + "2" * 62, 200 * KB, 3600)
    half = _pair(cache, "dd" + "3" * 62, 200 * KB, 3 * 3600, json_age_s=60)   # its .json is fresh: the pair is fresh
    young = _put(cache / "opera" / "downloading.tif", 400 * KB, 30)
    # far over the cap (100 KB), but only the old pair is older than 10 minutes
    removed, freed = fhttp.trim_cache(100 * KB)
    assert removed == 2 and freed == 200 * KB + 100
    assert not any(p.exists() for p in old)
    assert all(p.exists() for p in (*half, young)) and all(p.exists() for p in untouched)
    # with keep_newer_s=0 the remaining entries go too, each pair whole, oldest first
    removed, _ = fhttp.trim_cache(100 * KB, keep_newer_s=0)
    assert removed == 3 and not any(p.exists() for p in (*half, young))
    assert all(p.exists() for p in untouched)


def test_no_cap_and_default_cap(cache: Path, monkeypatch) -> None:
    f = _put(cache / "opera" / "a.tif", 300 * KB, 86400)
    assert fhttp.trim_cache(0) == (0, 0) and f.exists()                      # 0: no cap
    monkeypatch.setattr(config, "HTTP_CACHE_MAX_BYTES", 100 * KB)
    assert fhttp.trim_cache() == (1, 300 * KB) and not f.exists()            # the configured cap by default
    assert config.CACHE_TRIM_DIRS == ("http", "opera", "sentinel", "extras/sentinel2")


def test_automatic_trim_after_cache_writes_is_time_gated(cache: Path, monkeypatch) -> None:
    calls: list[int] = []
    monkeypatch.setattr(fhttp, "trim_cache", lambda *a, **k: calls.append(1) or (0, 0))
    monkeypatch.setattr(fhttp, "_transport", httpx.MockTransport(lambda r: httpx.Response(200, json={"n": str(r.url)})))
    clock = [1000.0]
    monkeypatch.setattr(fhttp.time, "monotonic", lambda: clock[0])
    fhttp.get_json("https://example.test/1")
    fhttp.get_json("https://example.test/2")
    assert calls == [1]                                                     # once, then gated
    clock[0] += fhttp.TRIM_EVERY_S - 1
    fhttp.get_json("https://example.test/3")
    assert calls == [1]
    clock[0] += 2
    fhttp.get_json("https://example.test/4")
    assert calls == [1, 1]                                                  # 10 minutes later: again
    fhttp.get_json("https://example.test/1")                                # a cache hit writes nothing
    assert calls == [1, 1]


def test_automatic_trim_never_breaks_a_request(cache: Path, monkeypatch) -> None:
    def boom(*a, **k):
        raise OSError("disk trouble")

    monkeypatch.setattr(fhttp, "trim_cache", boom)
    monkeypatch.setattr(fhttp, "_transport", httpx.MockTransport(lambda r: httpx.Response(200, json={"ok": 1})))
    assert fhttp.get_json("https://example.test/x") == {"ok": 1}


def test_automatic_trim_really_trims(cache: Path, untouched: list[Path], monkeypatch) -> None:
    stale = _put(cache / "sentinel" / "old.tif", 400 * KB, 86400)
    monkeypatch.setattr(config, "HTTP_CACHE_MAX_BYTES", 100 * KB)
    monkeypatch.setattr(fhttp, "_transport", httpx.MockTransport(lambda r: httpx.Response(200, json={"ok": 1})))
    fhttp.get_json("https://example.test/y")
    assert not stale.exists() and all(p.exists() for p in untouched)
    assert list((cache / "http").rglob("*.bin"))                            # the fresh entry stays (under 10 minutes)


def test_cache_status_lists_every_subfolder(cache: Path, untouched: list[Path]) -> None:
    _pair(cache, "ee" + "4" * 62, 10 * KB, 86400)
    _put(cache / "opera" / "t.tif", 20 * KB, 86400)
    _put(cache / "extras" / "sentinel2" / "c.png", 5 * KB, 86400)
    (cache / "empty_folder").mkdir()
    st = fhttp.cache_status()
    f = st["folders"]
    assert set(f) >= {"http", "opera", "extras/sentinel2", "extras", "firms", "floods", "gsi", "empty_folder", "."}
    assert f["http"] == {"files": 2, "bytes": 10 * KB + 100, "trimmed": True}
    assert f["opera"]["trimmed"] and f["extras/sentinel2"] == {"files": 1, "bytes": 5 * KB, "trimmed": True}
    assert f["extras"] == {"files": 1, "bytes": 200 * KB, "trimmed": False}      # extras/other is not trimmed
    assert f["firms"]["trimmed"] is False and f["empty_folder"] == {"files": 0, "bytes": 0, "trimmed": False}
    assert f["."] == {"files": 1, "bytes": 1 * KB, "trimmed": False}            # open_meteo_usage.json
    assert st["trimmed_bytes"] == 10 * KB + 100 + 20 * KB + 5 * KB
    assert st["cap_bytes"] == config.HTTP_CACHE_MAX_BYTES and st["trimmed_dirs"] == list(config.CACHE_TRIM_DIRS)


def test_cli_cache_status_and_trim(cache: Path, untouched: list[Path], capsys) -> None:
    _put(cache / "opera" / "big.tif", 300 * KB, 86400)
    assert cli.main(["cache", "status"]) == 0
    out = capsys.readouterr().out
    for name in ("http", "opera", "firms", "floods", "extras", "gsi"):
        if (cache / name).exists():
            assert f"  {name} " in out
    assert "cap: 1,024.0 MB" in out or "cap:" in out
    assert cli.main(["cache", "trim", "--max-mb", "0.1"]) == 0
    out = capsys.readouterr().out
    assert out.startswith("removed 1 files") and not (cache / "opera" / "big.tif").exists()
    assert all(p.exists() for p in untouched)
    with pytest.raises(SystemExit):
        cli.build_parser().parse_args(["cache"])                           # an action is required
