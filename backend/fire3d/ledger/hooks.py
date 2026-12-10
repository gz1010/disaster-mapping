"""The ledger's entry points, one guarded call in each place that makes or fetches a forecast (PLAN-7 3.5).

Every public function here **never raises**: a ledger failure is logged (secrets masked) and the caller goes on, so a
full disk or a locked index never fails a fire run, a flood refresh or a model comparison. Each returns what it
recorded (a record id, or a count) and does nothing when the ledger is switched off (``FIRE3D_LEDGER=0``).

* :func:`record_fire_run` (``spread/ensemble.py`` ``run_forecast``, right after the run is marked ready): one record
  per ready run, ``fire/<incident>/<run_id>``, with the run's ``forecast.json`` verbatim and the compact layers and
  member weather (:mod:`.compact`). ``mode`` is ``live`` for a run on a live bundle without a given start, else
  ``historical`` (D15).
* :func:`ensure_fire_run` (``api/live.py`` pruning, before a run is dropped; ``ledger backfill``): the same record for a
  run that has none yet (made before the ledger existed, or whose hook failed). Its mode comes from the bundle: a run
  of unknown start on a live bundle counts as ``live``; a run scored against what burned (``skill``) is a back-test,
  so ``historical``.
* :func:`backfill` (``ledger backfill``): the above for everything already on disk.
* :func:`record_gauge_forecasts` (``floods/live.py``, ``floods/build.py``): one ``official`` record per member gauge
  per NWS forecast issue time, ``flood/<flood>/<NWSLI>/<issued_ms>``, with the forecast rows of that issue verbatim,
  the issuer (the River Forecast Center as NWS names it) and the gauge's NWS page.
* :func:`record_nwm_series` (``floods/build.py``, the refresh rebuild): one ``model`` record per National Water Model
  range per reference time, ``nwm/<flood>/<reach>/<range>/<ref_ms>`` (so a series kept from an earlier build is not
  recorded twice).
* :func:`record_weather_at_fire` (``weather/compare.py`` after a live fetch): one record per model per model run,
  ``weather/<incident>/<model>/<fetched_ms>`` (Open-Meteo does not state the run time, so the fetch time stands in;
  a cached answer has the same fetch time and is not recorded twice), with the model's p10/p50/p90 series at the fire
  point as served.

Fire records name their weather models (the drivers and the anchor) and take the **lowest** registry status among
them (D2). A run on the synthetic fixture weather (``fixture:``) or on ERA5 alone names no anchor: its anchor is a
convention there, not a model that ran (backend-foundations-fix, SPEC 5.5).
"""

from __future__ import annotations

import functools
import hashlib
import logging
import threading
import time
from pathlib import Path
from typing import Any, Callable, TypeVar

import orjson

from .. import bundle, config
from ..timeutil import now_ms
from ..weather import registry
from . import compact, store

log = logging.getLogger(__name__)

T = TypeVar("T")
FIRE_ISSUER = "Disaster Mapping (pyretechnics {version})"
NWM_ISSUER = "NOAA/NWS National Water Center"
NWS_PREFIX = "NWS "
PROVIDER_OPEN_METEO = registry.OPEN_METEO          # "open-meteo"
PROVIDER_NWS = "nws"
PROVIDER_NWM = "noaa-nwm"
PROVIDER_FIXTURE = "fixture"                       # synthetic test data: no provider's terms apply
SYNTHETIC_PREFIX = "fixture-"                      # the demo bundles of scripts/make_fixture.py (fixture-live, ...)
AFTER_WRITE_EVERY_S = 3600.0                       # promotions sync and thinning, at most hourly per process

_after_write_lock = threading.Lock()
_after_write_at: dict[str, float] = {}             # ledger folder -> monotonic time of the last after-write pass


def guarded(default: Any) -> Callable[[Callable[..., T]], Callable[..., T]]:
    """Run the hook; on any exception log it (masked) and return ``default``. Nothing runs when the ledger is off."""

    def deco(fn: Callable[..., T]) -> Callable[..., T]:
        @functools.wraps(fn)
        def wrapper(*a: Any, **k: Any) -> T:
            if not store.enabled():
                return default
            try:
                return fn(*a, **k)
            except Exception as e:  # noqa: BLE001 - the ledger never fails its caller
                log.warning("ledger: %s failed: %s", fn.__name__, config.mask_secrets(f"{type(e).__name__}: {e}")[:300])
                return default

        return wrapper

    return deco


# ---------------------------------------------------------------------------------------------------------------
# Shared record fields
# ---------------------------------------------------------------------------------------------------------------
@functools.lru_cache(maxsize=1)
def app_commit() -> str | None:
    """The checked-out commit (12 hex characters) from ``.git``, read once per process; None outside a checkout."""
    try:
        git = config.REPO_ROOT / ".git"
        if git.is_file():                                   # a worktree: "gitdir: <path>"
            git = Path(git.read_text().split(":", 1)[1].strip())
        head = (git / "HEAD").read_text().strip()
        if not head.startswith("ref:"):
            return head[:12] or None
        ref = head.split(":", 1)[1].strip()
        p = git / ref
        if p.is_file():
            return p.read_text().strip()[:12] or None
        common = git / "commondir"
        roots = [git] + ([git / common.read_text().strip()] if common.is_file() else [])
        for r in roots:
            packed = r / "packed-refs"
            if packed.is_file():
                for line in packed.read_text().splitlines():
                    parts = line.split()
                    if len(parts) == 2 and parts[1] == ref:
                        return parts[0][:12]
            if (r / ref).is_file():
                return (r / ref).read_text().strip()[:12] or None
    except (OSError, IndexError, ValueError):
        return None
    return None


def base_record(**fields: Any) -> dict:
    """A ``LedgerRecord`` dict with the fields every record shares (``files`` and ``status`` filled at write)."""
    rec = {"where_name": None, "region": None, "models": [], "providers": [], "model_status": None, "shown": True,
           "start_ms": None, "end_ms": None, "recorded_ms": now_ms(), "app_version": str(config.VERSION),
           "app_commit": app_commit(), "settings_hash": None, "link": None, "files": [], "status": "recorded",
           "metrics_version": store.METRICS_VERSION}
    rec.update(fields)
    return rec


def _hash(obj: Any) -> str:
    return hashlib.sha256(orjson.dumps(obj, option=orjson.OPT_SORT_KEYS)).hexdigest()[:16]


def _bundle_mode(manifest: dict) -> str:
    return "live" if str(manifest.get("mode") or (manifest.get("summary") or {}).get("mode") or "") == "live" \
        else "historical"


def _after_write() -> None:
    """After a new record: sync ``promotions.jsonl`` and thin, at most once an hour per process and ledger folder."""
    key = str(store.root())
    with _after_write_lock:
        last = _after_write_at.get(key)
        if last is not None and time.monotonic() - last < AFTER_WRITE_EVERY_S:
            return
        _after_write_at[key] = time.monotonic()
    from . import promotions

    try:
        promotions.sync()
    except Exception as e:  # noqa: BLE001 - housekeeping
        log.warning("ledger: promotions sync failed: %s", config.mask_secrets(e))
    thin = getattr(store, "thin", None)
    if thin is not None:
        try:
            thin()
        except Exception as e:  # noqa: BLE001 - housekeeping
            log.warning("ledger: thinning failed: %s", config.mask_secrets(e))


def _write(rec: dict, payloads: dict[str, bytes]) -> bool:
    _, written = store.write_record(rec, payloads)
    if written:
        log.info("ledger: recorded %s (%s, %d files)", rec["id"], rec["mode"], len(payloads))
        _after_write()
    return written


# ---------------------------------------------------------------------------------------------------------------
# Fire runs
# ---------------------------------------------------------------------------------------------------------------
def is_synthetic(row: dict) -> bool:
    """A record (or index row) of synthetic test data: provider ``fixture`` (fixture weather, a synthetic flood), or
    made on a demo bundle (``fixture-*``) whatever weather it used. Recorded and kept like any record, but never
    counted on the Scorecard as a real forecast (review R1)."""
    return PROVIDER_FIXTURE in (row.get("providers") or []) or str(row.get("where_id") or "").startswith(
        SYNTHETIC_PREFIX)


def is_synthetic_bundle(bundle_id: str, manifest: dict | None = None) -> bool:
    """A demo bundle (``fixture-*``) or a flood bundle marked ``synthetic``."""
    summary = (manifest or {}).get("summary") or {}
    return str(bundle_id).startswith(SYNTHETIC_PREFIX) or bool(summary.get("synthetic"))


def anchor_is_a_model(source: str) -> bool:
    """False for the synthetic fixture weather and for ERA5-only weather, whose ``anchor`` is a convention."""
    s = str(source or "")
    return not s.startswith("fixture") and s not in ("open-meteo:archive:era5", "archive:era5")


def providers_of(source: str) -> list[str]:
    s = str(source or "")
    if s.startswith("fixture"):
        return [PROVIDER_FIXTURE]
    return [PROVIDER_OPEN_METEO] if "open-meteo" in s else []


def fire_models(weather: dict) -> tuple[list[str], str | None]:
    """``(models, model_status)`` of a run's ``ForecastManifest.weather``: the drivers (or the registry ensemble of a
    run made before brief 7) and the anchor, and the lowest status among them (the drivers' status as recorded in the
    run; the registry's for the anchor)."""
    drivers = [d for d in weather.get("drivers") or [] if isinstance(d, dict) and d.get("id")]
    ids = [str(d["id"]) for d in drivers]
    statuses = [str(d["status"]) for d in drivers if d.get("status") in registry.STATUS_RANK]
    ens = str(weather.get("ensemble") or "")
    if not ids and registry.is_ensemble(ens):
        ids, statuses = [ens], [registry.get(ens).status]
    source = str(weather.get("source") or "")
    if anchor_is_a_model(source):
        anchor = weather.get("anchor") or registry.anchor_from_source(source)
        row = registry.find(str(anchor))
        if row is not None and row.id not in ids:
            ids.append(row.id)
            statuses.append(row.status)
    status = min(statuses, key=registry.status_rank) if statuses else None
    return ids, status


def fire_record(fdoc: dict, manifest: dict, mode: str) -> dict:
    """The ``LedgerRecord`` dict (without files) of a ready run's ``forecast.json``."""
    weather = fdoc.get("weather") or {}
    summary = manifest.get("summary") or {}
    incident = str(fdoc.get("incident_id") or manifest.get("id"))
    models, status = fire_models(weather)
    model = fdoc.get("model") or {}
    start = int(fdoc["start_ms"])
    return base_record(
        id=f"fire/{incident}/{fdoc['run_id']}", hazard="fire", product="spread_ensemble", kind="model", mode=mode,
        where_id=incident, where_name=summary.get("name") or manifest.get("name"),
        region=summary.get("accuracy_region") or None,
        issuer=FIRE_ISSUER.format(version=model.get("version") or "unknown"),
        source=str(weather.get("source") or ""), models=models, providers=providers_of(weather.get("source")),
        model_status=status, issued_ms=int(fdoc["issued_ms"]), start_ms=start,
        end_ms=start + int(fdoc["horizon_h"]) * config.MS_PER_H,
        settings_hash=_hash({"model": model, "horizon_h": fdoc.get("horizon_h"), "ensemble": weather.get("ensemble"),
                             "members": weather.get("members")}))


def _record_fire_run(bdir: Path, run_id: str, setup: Any = None, mode: str | None = None) -> str | None:
    bdir = Path(bdir)
    fpath = bundle.forecast_dir(bdir, run_id) / "forecast.json"
    raw = fpath.read_bytes()
    fdoc = orjson.loads(raw)
    if fdoc.get("status") != "ready":
        return None
    manifest = bundle.load_manifest(bdir) or {}
    incident = str(fdoc.get("incident_id") or manifest.get("id") or bdir.name)
    rid = f"fire/{incident}/{run_id}"
    if store.exists(rid):
        return rid
    if mode is None:
        mode = "historical" if fdoc.get("skill") else _bundle_mode(manifest)
    rec = fire_record(fdoc, manifest, mode)
    payloads = {"forecast.json": raw, **compact.fire_layer_payloads(bdir, fdoc)}
    members = getattr(setup, "members", None)
    if members:
        mp = compact.members_payload(members, int(fdoc["start_ms"]), int(rec["end_ms"]))
        if mp is not None:
            payloads[compact.MEMBERS_FILE] = mp
    _write(rec, payloads)
    return rid


@guarded(None)
def record_fire_run(bdir: Path, run_id: str, setup: Any = None, mode: str | None = None) -> str | None:
    """Record a ready fire run (its id, or None). ``setup`` (a ``ForecastSetup``) adds the member weather; ``mode``
    ``live`` / ``historical`` (default: from the bundle)."""
    return _record_fire_run(bdir, run_id, setup, mode)


@guarded(None)
def ensure_fire_run(bdir: Path, run_id: str) -> str | None:
    """Record a ready run that the ledger does not hold yet (before it is pruned; backfill)."""
    return _record_fire_run(bdir, run_id, None, None)


# ---------------------------------------------------------------------------------------------------------------
# Floods: official NWS river forecasts and the National Water Model's series
# ---------------------------------------------------------------------------------------------------------------
def _flood_manifest(flood_id: str, bdir: Path | None) -> tuple[Path | None, dict]:
    from ..floods import store as fstore

    if bdir is None:
        try:
            bdir = fstore.flood_dir(flood_id)
        except ValueError:
            return None, {}
    return bdir, (bundle.load_manifest(bdir) or {}) if bdir is not None and Path(bdir).is_dir() else {}


def gauge_issuer(forecast: dict | None, synthetic: bool) -> str:
    """The River Forecast Center as NWS names it ("NWS West Gulf River Forecast Center"), else NWS itself."""
    fc = forecast or {}
    name = str(fc.get("producer_name") or "").strip()
    if not name:
        name = f"{fc.get('producer')} River Forecast Center" if fc.get("producer") else "National Weather Service"
    if synthetic or name.startswith(("NWS", "National Weather Service", "NOAA")):
        return name
    return NWS_PREFIX + name


def gauge_issue_ms(g: dict) -> int | None:
    """The NWS issue time of a gauge's forecast: the series' issue time, else the forecast summary's."""
    series = g.get("series") if isinstance(g.get("series"), dict) else {}
    t = series.get("forecast_issued_ms") or (g.get("forecast") or {}).get("issued_ms")
    return int(t) if t else None


def gauge_record(flood_id: str, manifest: dict, doc: dict, g: dict, issued: int) -> tuple[dict, dict]:
    """``(record, gauge.json payload)`` of one member gauge's forecast issued at ``issued`` (verbatim rows)."""
    synthetic = bool(doc.get("synthetic"))
    series = g.get("series") if isinstance(g.get("series"), dict) else {}
    same = series.get("forecast_issued_ms") is not None and int(series["forecast_issued_ms"]) == issued
    rows = list(series.get("forecast") or []) if same else []
    fc = g.get("forecast") if isinstance(g.get("forecast"), dict) else None
    times = [int(r[0]) for r in rows if r and r[0] is not None]
    if not times and fc and fc.get("max_ms"):
        times = [int(fc["max_ms"])]
    src = doc.get("source") if isinstance(doc.get("source"), dict) else {}
    issuer = gauge_issuer(fc, synthetic)
    link = g.get("url") or (fc or {}).get("url")
    payload = {
        "lid": g.get("lid"), "name": g.get("name"), "waterbody": g.get("waterbody"), "state": g.get("state"),
        "time_zone": g.get("time_zone"), "lat": g.get("lat"), "lon": g.get("lon"), "issuer": issuer, "link": link,
        "issued_ms": issued, "forecast": fc, "forecast_rows": rows,
        "stage_unit": series.get("stage_unit"), "flow_unit": series.get("flow_unit"),
        "thresholds": g.get("thresholds"), "rfc": g.get("rfc"), "wfo": g.get("wfo"),
        "data_attribution": g.get("data_attribution") or [], "source": src, "retrieved_ms": doc.get("retrieved_ms"),
        "synthetic": synthetic,
    }
    rec = base_record(
        id=f"flood/{flood_id}/{g['lid']}/{issued}", hazard="flood", product="gauge_forecast", kind="official",
        mode=_bundle_mode(manifest), where_id=flood_id, where_name=manifest.get("name"), issuer=issuer,
        source=str(src.get("name") or "NOAA National Water Prediction Service"),
        providers=[PROVIDER_FIXTURE if synthetic else PROVIDER_NWS], issued_ms=issued,
        start_ms=min(times) if times else None, end_ms=max(times) if times else None, link=link)
    return rec, payload


@guarded(0)
def record_gauge_forecasts(flood_id: str, gauges_doc: dict | None, *, bdir: Path | None = None) -> int:
    """Record each member gauge's NWS forecast once per issue time (``gauges_doc``: a ``RiverGaugesResponse`` dict, e.g.
    the bundle's ``gauges.json``); returns how many new records were written."""
    if not isinstance(gauges_doc, dict) or gauges_doc.get("status") != "available":
        return 0
    _, manifest = _flood_manifest(flood_id, bdir)
    n = 0
    for g in gauges_doc.get("gauges") or []:
        if not isinstance(g, dict) or not g.get("member") or not g.get("lid"):
            continue
        issued = gauge_issue_ms(g)
        if issued is None or store.exists(f"flood/{flood_id}/{g['lid']}/{issued}"):
            continue
        rec, payload = gauge_record(flood_id, manifest, gauges_doc, g, issued)
        n += int(_write(rec, {"gauge.json": compact.json_bytes(payload)}))
    return n


def nwm_records(flood_id: str, manifest: dict, doc: dict) -> list[tuple[dict, dict]]:
    """``(record, series.json payload)`` per National Water Model range in one ``nwm_series_<lid>.json`` file."""
    synthetic = bool(doc.get("synthetic"))
    src = doc.get("source") if isinstance(doc.get("source"), dict) else {}
    reach = str(doc.get("reach_id") or doc.get("lid") or "unknown")
    out = []
    for s in doc.get("series") or []:
        if not isinstance(s, dict) or not s.get("name") or s.get("reference_ms") is None:
            continue
        ref = int(s["reference_ms"])
        times = [int(p[0]) for p in s.get("points") or [] if p]
        payload = {**{k: v for k, v in doc.items() if k != "series"}, "series": [s]}
        rec = base_record(
            id=f"nwm/{flood_id}/{reach}/{s['name']}/{ref}", hazard="flood", product="nwm_series", kind="model",
            mode=_bundle_mode(manifest), where_id=flood_id, where_name=manifest.get("name"),
            issuer=str(src.get("name") or NWM_ISSUER) if synthetic else NWM_ISSUER,
            source=str(src.get("name") or doc.get("label") or "National Water Model"),
            providers=[PROVIDER_FIXTURE if synthetic else PROVIDER_NWM], issued_ms=ref,
            start_ms=min(times) if times else None, end_ms=max(times) if times else None, link=src.get("url"))
        out.append((rec, payload))
    return out


@guarded(0)
def record_nwm_series(flood_id: str, bdir: Path | None = None) -> int:
    """Record every National Water Model series the flood bundle keeps (``model/nwm_series_*.json``), once per range
    and reference time; returns how many new records were written."""
    bdir, manifest = _flood_manifest(flood_id, bdir)
    if bdir is None or not manifest:
        return 0
    n = 0
    for key, rel in sorted(((manifest.get("files") or {}).get("model") or {}).items()):
        if not str(key).startswith("nwm_series_"):
            continue
        try:
            doc = bundle.read_json(bundle.resolve_bundle_file(bdir, rel))
        except (OSError, ValueError):
            continue
        if not isinstance(doc, dict) or doc.get("status") != "available":
            continue
        for rec, payload in nwm_records(flood_id, manifest, doc):
            if not store.exists(rec["id"]):
                n += int(_write(rec, {"series.json": compact.json_bytes(payload)}))
    return n


@guarded(0)
def record_flood_bundle(flood_id: str, bdir: Path | None = None) -> int:
    """After a flood build or refresh: the gauge forecasts of its ``gauges.json`` and its NWM series."""
    bdir, manifest = _flood_manifest(flood_id, bdir)
    if bdir is None or manifest.get("status") != "ready":
        return 0
    try:
        gauges = bundle.read_json(Path(bdir) / "gauges.json")
    except (OSError, ValueError):
        gauges = None
    return record_gauge_forecasts(flood_id, gauges, bdir=bdir) + record_nwm_series(flood_id, bdir)


# ---------------------------------------------------------------------------------------------------------------
# Weather at the fire (the model comparison's fetch)
# ---------------------------------------------------------------------------------------------------------------
@guarded(0)
def record_weather_at_fire(incident_id: str, fetch: Any) -> int:
    """One record per model that answered in a live comparison fetch (``weather.compare.Fetch``), with its
    p10/p50/p90 series at the fire point as served; returns how many new records were written."""
    from ..weather import compare

    if str(getattr(fetch, "source", "")).startswith("fixture"):
        return 0
    try:
        bdir = bundle.bundle_dir(incident_id)
        manifest = bundle.load_manifest(bdir) or {}
    except (OSError, ValueError):
        manifest = {}
    summary = manifest.get("summary") or {}
    t = fetch.t_ms
    n = 0
    for m in fetch.models:
        if m.state != "ok" or m.fetched_ms is None or registry.find(m.id) is None:
            continue
        rid = f"weather/{incident_id}/{m.id}/{int(m.fetched_ms)}"
        if store.exists(rid):
            continue
        row = registry.get(m.id)
        band = compare._compare_model(fetch, m, t)
        have = [int(t[i]) for i in range(len(t)) if any(
            band.get(f) and band[f]["p50"][i] is not None for f in compare.FIELDS)]
        if not have:
            continue
        payload = {"incident_id": incident_id, "lat": fetch.lat, "lon": fetch.lon, "time_zone": fetch.time_zone,
                   "t_ms": [int(x) for x in t], "model": band, "source": fetch.source,
                   "provider_model": row.provider_model, "fetched_ms": int(m.fetched_ms)}
        rec = base_record(
            id=rid, hazard="weather", product="weather_at_fire", kind="model", mode=_bundle_mode(manifest),
            where_id=incident_id, where_name=summary.get("name") or manifest.get("name"),
            region=summary.get("accuracy_region") or None, issuer=row.issuer,
            source=f"{fetch.source}:{row.provider_model}", models=[row.id], providers=[row.provider],
            model_status=row.status, issued_ms=int(m.fetched_ms), start_ms=min(have), end_ms=max(have))
        n += int(_write(rec, {"weather.json": compact.json_bytes(payload)}))
    return n


# ---------------------------------------------------------------------------------------------------------------
# Backfill (``ledger backfill``)
# ---------------------------------------------------------------------------------------------------------------
def backfill(include_fixtures: bool = False) -> dict:
    """Record what is already on disk and not in the ledger: every ready fire run of every incident bundle (mode from
    its bundle and start, as :func:`ensure_fire_run`), and the gauge forecasts and NWM series of every ready flood
    bundle. Each record is guarded on its own. The demo bundles (``fixture-*``, synthetic floods) are skipped unless
    ``include_fixtures`` (``ledger backfill --include-fixtures``): ``data/ledger/`` cannot be rebuilt, and synthetic
    records are never counted on the Scorecard anyway (review R1). Returns ``{"fire_runs", "flood_records",
    "new_records", "skipped_fixtures"}`` (the last: demo bundles skipped)."""
    from ..floods import store as fstore

    out = {"fire_runs": 0, "flood_records": 0, "new_records": 0, "skipped_fixtures": 0}
    if not store.enabled():
        return out
    before = len(store.index_rows())
    for m in bundle.list_bundles():
        iid = str(m.get("id") or "")
        if not iid:
            continue
        if not include_fixtures and is_synthetic_bundle(iid, m):
            out["skipped_fixtures"] += 1
            continue
        try:
            bdir = bundle.bundle_dir(iid)
        except ValueError:
            continue
        for f in m.get("forecasts") or []:
            if isinstance(f, dict) and f.get("status") == "ready" and f.get("run_id"):
                if ensure_fire_run(bdir, str(f["run_id"])):
                    out["fire_runs"] += 1
    for fm in fstore.list_flood_bundles():
        fid = str(fm.get("id") or "")
        if not fid:
            continue
        if not include_fixtures and is_synthetic_bundle(fid, fm):
            out["skipped_fixtures"] += 1
            continue
        out["flood_records"] += int(record_flood_bundle(fid) or 0)
    out["new_records"] = len(store.index_rows()) - before
    return out
