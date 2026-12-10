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
  of unknown start on a live bundle counts as ``live``.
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
    rec = fire_record(fdoc, manifest, mode or _bundle_mode(manifest))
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
