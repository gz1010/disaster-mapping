"""config.SECRETS and fire3d.http.check_auth_headers (brief 7, PLAN-7 3.3): the secrets table drives masking and the
host check. Fake values only; a third row is added in memory only (the project has two secrets)."""

from __future__ import annotations

import logging
from pathlib import Path

import httpx
import pytest

from fire3d import config
from fire3d import http as fhttp

FAKE_FIRMS = "0123456789abcdef0123456789abcdef"                                  # not a real key
FAKE_TOKEN = "eyJ0eXAiOiJKV1QiLCJmYWtlIjoic2VjcmV0cyJ9.ZmFrZS1wYXlsb2Fk.ZmFrZS1zaWc"   # not a real token
THIRD_VALUE = "third-fake-credential-7f3a9c"                                      # not a real key
PODAAC = "https://archive.podaac.earthdata.nasa.gov/podaac-ops-cumulus-protected/x.tif"
FIRMS_URL = f"https://firms.modaps.eosdis.nasa.gov/api/area/csv/{FAKE_FIRMS}/VIIRS_SNPP_NRT/world/1"


@pytest.fixture
def fake_secrets(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(config, "FIRMS_MAP_KEY", FAKE_FIRMS)
    monkeypatch.setattr(config, "EARTHDATA_TOKEN", FAKE_TOKEN)


@pytest.fixture
def third_row(monkeypatch: pytest.MonkeyPatch, fake_secrets) -> config.Secret:
    """A third header secret, in memory only: its value comes from the environment (no module attribute)."""
    row = config.Secret("FIRE3D_TEST_THIRD_KEY", ("api.third.test",), "header", "x-api-key")
    monkeypatch.setattr(config, "SECRETS", {**config.SECRETS, row.env: row})
    monkeypatch.setenv(row.env, THIRD_VALUE)
    return row


@pytest.fixture
def rec(tmp_data_dir, monkeypatch: pytest.MonkeyPatch) -> list[httpx.Request]:
    calls: list[httpx.Request] = []

    def handler(request: httpx.Request) -> httpx.Response:
        calls.append(request)
        return httpx.Response(200, json={"ok": True})

    monkeypatch.setattr(fhttp, "_transport", httpx.MockTransport(handler))
    return calls


# --- the table ----------------------------------------------------------------------------------------------------
def test_two_rows_and_the_secret_headers() -> None:
    assert list(config.SECRETS) == ["FIRMS_MAP_KEY", "EARTHDATA_TOKEN"]
    firms, earth = config.SECRETS["FIRMS_MAP_KEY"], config.SECRETS["EARTHDATA_TOKEN"]
    assert (firms.env, firms.hosts, firms.carrier, firms.header) == ("FIRMS_MAP_KEY", ("firms.modaps.eosdis.nasa.gov",), "url", None)
    assert (earth.env, earth.carrier, earth.header) == ("EARTHDATA_TOKEN", "header", "authorization")
    assert earth.hosts == config.EARTHDATA_AUTH_HOSTS == ("archive.podaac.earthdata.nasa.gov",)
    assert config.SECRET_HEADERS == ("authorization", "x-api-key", "x-goog-api-key", "api-key")
    for name, row in config.SECRETS.items():
        assert row.env == name and all(h == h.lower() and "*" not in h for h in row.hosts)


def test_secret_value_reads_the_module_attribute_at_call_time(monkeypatch) -> None:
    monkeypatch.setattr(config, "FIRMS_MAP_KEY", None)
    monkeypatch.setattr(config, "EARTHDATA_TOKEN", None)
    assert config.secret_value("FIRMS_MAP_KEY") is None and config.secret_values() == []
    monkeypatch.setattr(config, "FIRMS_MAP_KEY", FAKE_FIRMS)
    assert config.secret_value("FIRMS_MAP_KEY") == FAKE_FIRMS
    assert [(s.env, v == FAKE_FIRMS) for s, v in config.secret_values()] == [("FIRMS_MAP_KEY", True)]


def test_every_value_is_masked(third_row) -> None:
    text = f"url {FIRMS_URL} header Bearer {FAKE_TOKEN} key={THIRD_VALUE} again {FAKE_FIRMS}{THIRD_VALUE}"
    masked = config.mask_secrets(text)
    for v in (FAKE_FIRMS, FAKE_TOKEN, THIRD_VALUE):
        assert masked.count(v) == 0
    assert masked.count("***") >= 4
    assert config.mask_secrets(ValueError(THIRD_VALUE)) == "***"


# --- headers: refused before any request -------------------------------------------------------------------------
@pytest.mark.parametrize("url", ["https://example.test/x", "http://archive.podaac.earthdata.nasa.gov/x",
                                 "https://archive.podaac.earthdata.nasa.gov.evil.test/x", "https://api.third.test.evil/x"])
@pytest.mark.parametrize("header", ["Authorization", "X-Api-Key", "x-goog-api-key", "API-KEY"])
def test_secret_headers_refused_outside_their_hosts(rec, fake_secrets, url: str, header: str, tmp_path: Path) -> None:
    for value in (f"Bearer {FAKE_TOKEN}", "some-other-credential"):
        for call in (lambda: fhttp.get_json(url, headers={header: value}),
                     lambda: fhttp.stream_download(url, tmp_path / "f.bin", headers={header: value})):
            with pytest.raises(ValueError) as ei:
                call()
            assert str(ei.value).count(FAKE_TOKEN) == 0 and "some-other-credential" not in str(ei.value)
    assert rec == []


def test_secret_headers_allowed_to_their_hosts(rec, fake_secrets) -> None:
    fhttp.get_json(PODAAC, headers={"Authorization": f"Bearer {FAKE_TOKEN}"}, ttl_s=0)
    fhttp.get_json(PODAAC, headers={"X-Api-Key": "a-podaac-key"}, ttl_s=0)     # any secret header: header-secret hosts
    fhttp.get_json("https://example.test/plain", headers={"Accept": "application/json"}, ttl_s=0)
    assert len(rec) == 3 and rec[0].headers["authorization"] == f"Bearer {FAKE_TOKEN}"


def test_a_third_row_is_one_table_entry(rec, third_row) -> None:
    """A fake third header secret works from its row alone: its value goes to its host only, the Earthdata token
    still only to PO.DAAC, and any other credential header to the hosts of either header secret."""
    fhttp.get_json("https://api.third.test/v1", headers={"X-Api-Key": THIRD_VALUE}, ttl_s=0)
    fhttp.get_json("https://api.third.test/v1", headers={"X-Api-Key": "not-a-configured-value"}, ttl_s=0)
    assert len(rec) == 2
    refused = [
        ("https://archive.podaac.earthdata.nasa.gov/x", {"X-Api-Key": THIRD_VALUE}),   # the third value: its host only
        ("https://example.test/x", {"X-Api-Key": THIRD_VALUE}),
        ("https://api.third.test/v1", {"Authorization": f"Bearer {FAKE_TOKEN}"}),       # the token: PO.DAAC only
        ("http://api.third.test/v1", {"X-Api-Key": THIRD_VALUE}),                      # https only
    ]
    for url, headers in refused:
        with pytest.raises(ValueError) as ei:
            fhttp.get_json(url, headers=headers, ttl_s=0)
        assert THIRD_VALUE not in str(ei.value) and FAKE_TOKEN not in str(ei.value)
    assert len(rec) == 2
    assert config.mask_secrets(f"x-api-key: {THIRD_VALUE}") == "x-api-key: ***"


# --- secrets in addresses ------------------------------------------------------------------------------------------
def test_url_secret_only_in_its_own_hosts_addresses(rec, fake_secrets, tmp_path: Path) -> None:
    fhttp.get_bytes(FIRMS_URL, ttl_s=0)
    assert len(rec) == 1
    refused = [
        (f"https://example.test/api/{FAKE_FIRMS}/x", None),
        ("https://example.test/api", {"MAP_KEY": FAKE_FIRMS}),
        (FIRMS_URL.replace("https://", "http://"), None),
        (f"https://firms.modaps.eosdis.nasa.gov.evil.test/api/{FAKE_FIRMS}", None),
    ]
    for url, params in refused:
        with pytest.raises(ValueError) as ei:
            fhttp.get_bytes(url, params=params, ttl_s=0)
        assert FAKE_FIRMS not in str(ei.value)
        with pytest.raises(ValueError):
            fhttp.stream_download(url, tmp_path / "d.bin", params=params)
    assert len(rec) == 1


def test_header_secret_never_in_an_address(rec, fake_secrets, third_row) -> None:
    for url, params in ((PODAAC, {"token": FAKE_TOKEN}), (f"{PODAAC}?t={FAKE_TOKEN}", None),
                        ("https://api.third.test/v1", {"key": THIRD_VALUE})):
        with pytest.raises(ValueError) as ei:
            fhttp.get_json(url, params=params, ttl_s=0)
        assert FAKE_TOKEN not in str(ei.value) and THIRD_VALUE not in str(ei.value)
    assert rec == []


def test_a_third_url_row(rec, fake_secrets, monkeypatch) -> None:
    row = config.Secret("FIRE3D_TEST_URL_KEY", ("api.url.test",), "url")
    monkeypatch.setattr(config, "SECRETS", {**config.SECRETS, row.env: row})
    monkeypatch.setenv(row.env, THIRD_VALUE)
    fhttp.get_json("https://api.url.test/v1", params={"key": THIRD_VALUE}, ttl_s=0)
    with pytest.raises(ValueError):
        fhttp.get_json("https://example.test/v1", params={"key": THIRD_VALUE}, ttl_s=0)
    assert len(rec) == 1 and config.mask_secrets(f"key={THIRD_VALUE}").count(THIRD_VALUE) == 0


# --- values never reach logs, errors or the cache ---------------------------------------------------------------
def test_values_never_reach_logs_errors_or_cache(tmp_data_dir, third_row, monkeypatch, caplog) -> None:
    caplog.set_level(logging.DEBUG)
    answers = iter([httpx.Response(200, json={"rows": 1}), httpx.Response(404, text=f"no such key {FAKE_FIRMS}")])
    monkeypatch.setattr(fhttp, "_transport", httpx.MockTransport(lambda r: next(answers)))
    assert fhttp.get_json(FIRMS_URL, ttl_s=None) == {"rows": 1}
    with pytest.raises(fhttp.HttpError) as ei:
        fhttp.get_json(FIRMS_URL.replace("/1", "/2"), ttl_s=None)
    err = str(ei.value) + ei.value.message + ei.value.url
    key = fhttp.cache_key("GET", FIRMS_URL)
    files = [p for p in Path(config.CACHE_DIR).rglob("*") if p.is_file()]
    logged = "\n".join(r.getMessage() for r in caplog.records)
    for v in (FAKE_FIRMS, FAKE_TOKEN, THIRD_VALUE):
        assert err.count(v) == 0 and logged.count(v) == 0 and key.count(v) == 0
        assert files and all(p.read_bytes().count(v.encode()) == 0 for p in files)
    # the key's value never enters the hash: another key value gives the same cache key
    other = "fedcba9876543210fedcba9876543210"
    monkeypatch.setattr(config, "FIRMS_MAP_KEY", other)
    assert fhttp.cache_key("GET", FIRMS_URL.replace(FAKE_FIRMS, other)) == key


# --- review R5 (brief 7): one source of truth for where the Earthdata token may go --------------------------------
def test_the_table_is_the_only_list_of_earthdata_hosts(monkeypatch) -> None:
    """EARTHDATA_AUTH_HOSTS is a copy of the table's row, and the host check reads the table: adding a host to the row
    lets the header through; there is no second list to forget."""
    import dataclasses

    row = config.SECRETS["EARTHDATA_TOKEN"]
    assert config.EARTHDATA_AUTH_HOSTS is row.hosts
    url = "https://data.example.org/file.tif"
    with pytest.raises(ValueError):
        fhttp.check_auth_headers(url, {"Authorization": "Bearer abc"})
    monkeypatch.setitem(config.SECRETS, "EARTHDATA_TOKEN", dataclasses.replace(row, hosts=row.hosts + ("data.example.org",)))
    fhttp.check_auth_headers(url, {"Authorization": "Bearer abc"})          # allowed by the row alone
