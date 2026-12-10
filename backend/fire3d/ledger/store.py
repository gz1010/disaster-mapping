"""The forecast ledger's folder (PLAN-7 3.5 and 4.6, D8): ``config.LEDGER_DIR`` (``data/ledger/``), read at call time.

Layout::

    index.sqlite                     one row per record (WAL journal, 5 s busy timeout: the API's threads and command-
                                     line runs both write); indexes on (hazard, where_id, issued_ms), (product,
                                     issued_ms) and (mode, hazard). It can be rebuilt from the records (:func:`reindex`).
    records/<hazard>/<yyyy>/<mm>/<safe id>/record.json   the LedgerRecord, plus its payload files
    promotions.jsonl                 model status changes (:mod:`.promotions`)
    removed.jsonl                    removals by provider (:func:`remove_provider`)

Rules:

* **Append-only.** A record is written once (payloads first, ``record.json`` last, each atomically, then the index
  row) and never rewritten with other content: writing an id that exists returns the stored record. Thinning and
  removal change only ``status`` (and drop payload files); the ``files`` list keeps every payload's name, size and
  sha256 for ever, as a receipt.
* **Config at call time** (critique F6): :func:`root`, :func:`enabled` and :func:`cap_bytes` read ``config`` on every
  call, so a test's monkeypatch takes effect.
* ``<safe id>`` is the id with ``/`` replaced by ``__`` and every other character outside ``[A-Za-z0-9._-]`` by ``-``;
  ``<yyyy>/<mm>`` are the UTC year and month of ``issued_ms``.
"""

from __future__ import annotations

import base64
import contextlib
import logging
import re
import sqlite3
from pathlib import Path
from typing import Any, Iterator

import orjson

from .. import bundle, config
from ..contracts import LedgerRecord, validate_strict
from ..timeutil import ms_to_dt, now_ms
from . import compact

log = logging.getLogger(__name__)

METRICS_VERSION = 1
INDEX_NAME = "index.sqlite"
RECORDS_DIR = "records"
RECORD_JSON = "record.json"
PROMOTIONS_NAME = "promotions.jsonl"
REMOVED_NAME = "removed.jsonl"
BUSY_TIMEOUT_S = 5.0
WARN_SHARE = 0.8                          # LedgerTotals.warn at 80 % of the cap (D7)
LIST_MAX = 200

SCHEMA = """
CREATE TABLE IF NOT EXISTS records(
    id TEXT PRIMARY KEY, hazard TEXT NOT NULL, product TEXT NOT NULL, kind TEXT NOT NULL, mode TEXT NOT NULL,
    where_id TEXT NOT NULL, region TEXT, issuer TEXT, models TEXT NOT NULL, providers TEXT NOT NULL,
    model_status TEXT, shown INT NOT NULL, issued_ms INT NOT NULL, start_ms INT, recorded_ms INT NOT NULL,
    status TEXT NOT NULL, bytes INT NOT NULL, path TEXT NOT NULL, end_ms INT);
CREATE INDEX IF NOT EXISTS records_hazard_where ON records(hazard, where_id, issued_ms);
CREATE INDEX IF NOT EXISTS records_product ON records(product, issued_ms);
CREATE INDEX IF NOT EXISTS records_mode ON records(mode, hazard);
"""
INDEX_COLUMNS = ("id, hazard, product, kind, mode, where_id, region, issuer, models, providers, model_status, shown, "
                 "issued_ms, start_ms, recorded_ms, status, bytes, path, end_ms")
FILTERS = ("hazard", "where", "product", "model", "kind", "mode")


class LedgerMissing(FileNotFoundError):
    """The ledger folder or its index does not exist (nothing recorded yet)."""


# ---------------------------------------------------------------------------------------------------------------
# Config (read at call time)
# ---------------------------------------------------------------------------------------------------------------
def root() -> Path:
    return Path(config.LEDGER_DIR)


def enabled() -> bool:
    return bool(config.LEDGER_ENABLED)


def cap_bytes() -> int:
    return int(config.LEDGER_MAX_BYTES)


# ---------------------------------------------------------------------------------------------------------------
# Paths
# ---------------------------------------------------------------------------------------------------------------
def safe_id(record_id: str) -> str:
    return re.sub(r"[^A-Za-z0-9._-]", "-", str(record_id).replace("/", "__"))


def record_rel_dir(rec: dict) -> str:
    dt = ms_to_dt(int(rec["issued_ms"]))
    return f"{RECORDS_DIR}/{rec['hazard']}/{dt:%Y}/{dt:%m}/{safe_id(rec['id'])}"


def _read_json(path: Path) -> Any | None:
    try:
        return orjson.loads(path.read_bytes())
    except (OSError, orjson.JSONDecodeError):
        return None


def folder_bytes(d: Path) -> int:
    try:
        return sum(p.stat().st_size for p in d.iterdir() if p.is_file())
    except OSError:
        return 0


# ---------------------------------------------------------------------------------------------------------------
# The index
# ---------------------------------------------------------------------------------------------------------------
@contextlib.contextmanager
def connect(base: Path | None = None, *, create: bool = True) -> Iterator[sqlite3.Connection]:
    """A connection to ``index.sqlite`` (WAL, 5 s busy timeout), closed on exit. ``create=False`` raises
    :class:`LedgerMissing` instead of creating a missing ledger (read-only callers)."""
    base = root() if base is None else Path(base)
    path = base / INDEX_NAME
    if not create and not path.is_file():
        raise LedgerMissing(str(path))
    base.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(path), timeout=BUSY_TIMEOUT_S)
    try:
        conn.row_factory = sqlite3.Row
        conn.execute(f"PRAGMA busy_timeout={int(BUSY_TIMEOUT_S * 1000)}")
        conn.execute("PRAGMA journal_mode=WAL")
        conn.executescript(SCHEMA)
        cols = {r[1] for r in conn.execute("PRAGMA table_info(records)")}
        if "end_ms" not in cols:                       # an index made before the scorecard needed end_ms
            conn.execute("ALTER TABLE records ADD COLUMN end_ms INT")
        yield conn
        conn.commit()
    finally:
        conn.close()


def _row(rec: dict, rel: str, nbytes: int) -> tuple:
    return (rec["id"], rec["hazard"], rec["product"], rec["kind"], rec["mode"], rec["where_id"], rec.get("region"),
            rec.get("issuer"), orjson.dumps(list(rec.get("models") or [])).decode(),
            orjson.dumps(list(rec.get("providers") or [])).decode(), rec.get("model_status"),
            1 if rec.get("shown", True) else 0, int(rec["issued_ms"]),
            None if rec.get("start_ms") is None else int(rec["start_ms"]), int(rec["recorded_ms"]), rec["status"],
            int(nbytes), rel, None if rec.get("end_ms") is None else int(rec["end_ms"]))


def _insert(conn: sqlite3.Connection, rec: dict, rel: str, nbytes: int) -> None:
    conn.execute(f"INSERT OR IGNORE INTO records({INDEX_COLUMNS}) VALUES ({','.join('?' * 19)})", _row(rec, rel, nbytes))


def path_of(record_id: str, base: Path | None = None) -> str | None:
    """The record's folder (relative to the ledger) from the index; None when it is not recorded."""
    try:
        with connect(base, create=False) as conn:
            row = conn.execute("SELECT path FROM records WHERE id = ?", (record_id,)).fetchone()
    except LedgerMissing:
        return None
    return None if row is None else str(row["path"])


def exists(record_id: str) -> bool:
    """True when ``record_id`` is in the index, whatever its status (a removed record is never recorded again)."""
    return path_of(record_id) is not None


# ---------------------------------------------------------------------------------------------------------------
# Write and read
# ---------------------------------------------------------------------------------------------------------------
def write_record(rec: dict, payloads: dict[str, bytes]) -> tuple[dict, bool]:
    """Write one record with its payload files; ``(record, True)``. An id already in the ledger (or a complete
    ``record.json`` already on disk, which is then indexed) is left as it is: ``(stored record, False)``."""
    base = root()
    rel = path_of(rec["id"], base)
    if rel is not None:
        return (_read_json(base / rel / RECORD_JSON) or rec), False
    rel = record_rel_dir(rec)
    d = base / rel
    on_disk = _read_json(d / RECORD_JSON)
    if isinstance(on_disk, dict) and on_disk.get("id") == rec["id"]:
        with connect(base) as conn:
            _insert(conn, on_disk, rel, folder_bytes(d))
        return on_disk, False
    for name in payloads:
        if "/" in name or name in (RECORD_JSON, "") or name.startswith("."):
            raise ValueError(f"invalid ledger payload name {name!r}")
    validate_strict(LedgerRecord, {**rec, "files": []})          # fail before any file is written
    files = []
    for name in sorted(payloads):
        data = payloads[name]
        bundle.atomic_write_bytes(d / name, data)
        files.append({"name": name, "bytes": len(data), "sha256": compact.sha256(data)})
    out = {**rec, "files": files}
    validate_strict(LedgerRecord, out)
    body = compact.json_bytes(out)
    bundle.atomic_write_bytes(d / RECORD_JSON, body)
    with connect(base) as conn:
        _insert(conn, out, rel, sum(f["bytes"] for f in files) + len(body))
    return out, True


def update_record(rec: dict, rel: str, base: Path | None = None) -> None:
    """Rewrite ``record.json`` with a new ``status`` (thinning, removal) and update the index row's status and bytes."""
    base = root() if base is None else base
    d = base / rel
    bundle.atomic_write_bytes(d / RECORD_JSON, compact.json_bytes(rec))
    with connect(base) as conn:
        conn.execute("UPDATE records SET status = ?, bytes = ? WHERE id = ?", (rec["status"], folder_bytes(d), rec["id"]))


def get(record_id: str, *, include_removed: bool = False) -> dict | None:
    """The ``LedgerRecord`` dict of ``record_id``; None when unknown (or removed, unless ``include_removed``)."""
    base = root()
    rel = path_of(record_id, base)
    if rel is None:
        return None
    rec = _read_json(base / rel / RECORD_JSON)
    if not isinstance(rec, dict) or (rec.get("status") == "removed" and not include_removed):
        return None
    return rec


def read_payload(record_id: str, name: str) -> bytes | None:
    """One payload file of a record (None when the record, or the file, is gone)."""
    base = root()
    rel = path_of(record_id, base)
    if rel is None or "/" in name:
        return None
    try:
        return (base / rel / name).read_bytes()
    except OSError:
        return None


# ---------------------------------------------------------------------------------------------------------------
# Lists
# ---------------------------------------------------------------------------------------------------------------
def encode_cursor(issued_ms: int, record_id: str) -> str:
    return base64.urlsafe_b64encode(orjson.dumps([int(issued_ms), str(record_id)])).decode().rstrip("=")


def decode_cursor(cursor: str) -> tuple[int, str]:
    """The (issued_ms, id) a cursor points after; ValueError for anything this module did not make."""
    try:
        raw = base64.urlsafe_b64decode(cursor + "=" * (-len(cursor) % 4))
        ms, rid = orjson.loads(raw)
        if not isinstance(ms, int) or isinstance(ms, bool) or not isinstance(rid, str):
            raise TypeError
        return ms, rid
    except (ValueError, TypeError, orjson.JSONDecodeError):
        raise ValueError("invalid cursor") from None


def _where(filters: dict[str, str | None], include_removed: bool) -> tuple[str, list]:
    sql, args = [], []
    for key in FILTERS:
        v = filters.get(key)
        if v is None or v == "":
            continue
        if key == "model":
            sql.append("instr(models, ?) > 0")
            args.append(orjson.dumps(str(v)).decode())     # the quoted id inside the JSON list: an exact match
        else:
            sql.append(f"{'where_id' if key == 'where' else key} = ?")
            args.append(str(v))
    if not include_removed:
        sql.append("status != 'removed'")
    return (" WHERE " + " AND ".join(sql)) if sql else "", args


def list_records(filters: dict[str, str | None] | None = None, *, limit: int = 50, cursor: str | None = None,
                 include_removed: bool = False) -> tuple[list[dict], int, str | None]:
    """``(records, total, next_cursor)``: newest ``issued_ms`` first (ties by id), removed records hidden. ``total``
    counts every match; ``next_cursor`` is None on the last page. A missing ledger gives ``([], 0, None)``."""
    limit = max(1, min(int(limit), LIST_MAX))
    where, args = _where(filters or {}, include_removed)
    base = root()
    try:
        with connect(base, create=False) as conn:
            total = int(conn.execute(f"SELECT COUNT(*) FROM records{where}", args).fetchone()[0])
            page_sql, page_args = where, list(args)
            if cursor:
                ms, rid = decode_cursor(cursor)
                page_sql += (" AND " if page_sql else " WHERE ") + "(issued_ms < ? OR (issued_ms = ? AND id < ?))"
                page_args += [ms, ms, rid]
            rows = conn.execute(f"SELECT id, path, issued_ms FROM records{page_sql} ORDER BY issued_ms DESC, id DESC "
                                f"LIMIT ?", [*page_args, limit + 1]).fetchall()
    except LedgerMissing:
        if cursor:
            decode_cursor(cursor)
        return [], 0, None
    more = len(rows) > limit
    rows = rows[:limit]
    out = []
    for r in rows:
        rec = _read_json(base / r["path"] / RECORD_JSON)
        if isinstance(rec, dict):
            out.append(rec)
    nxt = encode_cursor(rows[-1]["issued_ms"], rows[-1]["id"]) if more and rows else None
    return out, total, nxt


def index_rows(base: Path | None = None) -> list[dict]:
    """Every index row as a dict (``models`` and ``providers`` decoded); [] for a missing ledger."""
    try:
        with connect(base, create=False) as conn:
            rows = conn.execute("SELECT * FROM records").fetchall()
    except LedgerMissing:
        return []
    out = []
    for r in rows:
        d = dict(r)
        d["models"] = orjson.loads(d["models"] or "[]")
        d["providers"] = orjson.loads(d["providers"] or "[]")
        out.append(d)
    return out


def top_level_bytes(base: Path | None = None) -> int:
    """The index and the two log files (``index.sqlite`` with its WAL files, ``promotions.jsonl``, ``removed.jsonl``)."""
    base = root() if base is None else base
    names = (INDEX_NAME, INDEX_NAME + "-wal", INDEX_NAME + "-shm", PROMOTIONS_NAME, REMOVED_NAME)
    total = 0
    for n in names:
        try:
            total += (base / n).stat().st_size
        except OSError:
            pass
    return total


def totals(now: int | None = None) -> dict:
    """``LedgerTotals``: records (not removed), bytes on disk (records plus the index and logs), the cap, the oldest
    and newest issue times, and ``warn`` at 80 % of the cap."""
    rows = [r for r in index_rows() if r["status"] != "removed"]
    nbytes = sum(int(r["bytes"]) for r in rows) + top_level_bytes()
    cap = cap_bytes()
    issued = [int(r["issued_ms"]) for r in rows]
    return {"records": len(rows), "bytes": int(nbytes), "cap_bytes": int(cap),
            "oldest_ms": min(issued) if issued else None, "newest_ms": max(issued) if issued else None,
            "warn": bool(cap > 0 and nbytes >= WARN_SHARE * cap)}


def reindex(base: Path | None = None) -> int:
    """Rebuild ``index.sqlite`` from every ``records/**/record.json``; returns the number of records indexed."""
    base = root() if base is None else Path(base)
    found: list[tuple[dict, str, int]] = []
    for p in sorted((base / RECORDS_DIR).glob(f"*/*/*/*/{RECORD_JSON}")):
        rec = _read_json(p)
        if isinstance(rec, dict) and rec.get("id"):
            found.append((rec, p.parent.relative_to(base).as_posix(), folder_bytes(p.parent)))
    with connect(base) as conn:
        conn.execute("DELETE FROM records")
        for rec, rel, nbytes in found:
            _insert(conn, rec, rel, nbytes)
    return len(found)


# ---------------------------------------------------------------------------------------------------------------
# Thinning and the cap (PLAN-7 3.5, D7) and removal by provider
# ---------------------------------------------------------------------------------------------------------------
FIRE_RUN_PRODUCT = "spread_ensemble"
THIN_AFTER_DAYS = 30                      # fire-run payloads older than this: one run per 6 h per fire and weather set
THIN_DAILY_AFTER_DAYS = 365               # older than this: one per day
THIN_STEP_MS = 6 * 3_600_000
DAY_MS = 24 * 3_600_000
# small payloads that are the record itself: thinning never drops them (removal by provider does)
KEPT_PAYLOADS = frozenset({"forecast.json", "gauge.json", "series.json", "weather.json"})


def _drop_payloads(base: Path, rel: str, status: str, keep: frozenset[str]) -> tuple[bool, int, int]:
    """Delete a record's payload files except ``keep`` and set its ``status``; ``(changed, freed, folder bytes)``.
    Thinning (``keep`` = :data:`KEPT_PAYLOADS`) changes nothing when there is nothing left to drop."""
    d = base / rel
    rec = _read_json(d / RECORD_JSON)
    if not isinstance(rec, dict):
        return False, 0, 0
    names = [str(f.get("name") or "") for f in rec.get("files") or [] if isinstance(f, dict)]
    names = [n for n in names if n and n not in keep and n != RECORD_JSON and "/" not in n and not n.startswith(".")]
    present = [n for n in names if (d / n).is_file()]
    if status == "thinned" and (not present or rec.get("status") == "removed"):
        return False, 0, folder_bytes(d)
    before = folder_bytes(d)
    for n in present:
        (d / n).unlink(missing_ok=True)
    rec["status"] = status                    # the files list stays as a receipt of what was recorded
    bundle.atomic_write_bytes(d / RECORD_JSON, compact.json_bytes(rec))
    after = folder_bytes(d)
    return True, max(0, before - after), after


def _set_status(base: Path, changes: list[tuple[str, int, str]]) -> None:
    if changes:
        with connect(base) as conn:
            conn.executemany("UPDATE records SET status = ?, bytes = ? WHERE id = ?", changes)


def age_thin_ids(rows: list[dict], now: int) -> list[str]:
    """Fire runs to thin by age: older than 30 days, one run kept per 6 h (older than 365 days: per UTC day) per fire
    and weather set (its ``models``, so a shadow model's runs are thinned among themselves); the earliest run of
    each step is kept."""
    groups: dict[tuple, list[dict]] = {}
    for r in rows:
        if r["product"] != FIRE_RUN_PRODUCT or r["status"] == "removed":
            continue
        age = now - int(r["issued_ms"])
        if age <= THIN_AFTER_DAYS * DAY_MS:
            continue
        step = DAY_MS if age > THIN_DAILY_AFTER_DAYS * DAY_MS else THIN_STEP_MS
        key = (r["where_id"], tuple(r["models"]), step, int(r["issued_ms"]) // step)
        groups.setdefault(key, []).append(r)
    out = []
    for g in groups.values():
        g.sort(key=lambda r: (int(r["issued_ms"]), r["id"]))
        out.extend(r["id"] for r in g[1:] if r["status"] == "recorded")
    return sorted(out)


def thin(now: int | None = None, *, cap: int | None = None) -> dict:
    """Thin the ledger: fire-run payloads by age (:func:`age_thin_ids`), then, while the ledger is over its cap
    (``LEDGER_MAX_BYTES``, 0 = none), the droppable payloads of the oldest records first. A thinned record keeps its
    ``record.json`` and its small JSON payload (``status "thinned"``); no record is ever deleted. Returns
    ``{"by_age", "by_cap", "freed_bytes", "bytes", "cap_bytes", "over_cap"}``."""
    base = root()
    now = now_ms() if now is None else int(now)
    cap = cap_bytes() if cap is None else int(cap)
    rows = index_rows(base)
    out = {"by_age": 0, "by_cap": 0, "freed_bytes": 0, "bytes": 0, "cap_bytes": cap, "over_cap": False}
    if not rows:
        return out
    by_id = {r["id"]: r for r in rows}
    total = sum(int(r["bytes"]) for r in rows if r["status"] != "removed") + top_level_bytes(base)
    changes: list[tuple[str, int, str]] = []
    for rid in age_thin_ids(rows, now):
        r = by_id[rid]
        changed, freed, nbytes = _drop_payloads(base, r["path"], "thinned", KEPT_PAYLOADS)
        if changed:
            r["status"] = "thinned"
            changes.append(("thinned", nbytes, rid))
            out["by_age"] += 1
            out["freed_bytes"] += freed
            total -= freed
    if cap > 0 and total > cap:
        for r in sorted((r for r in rows if r["status"] == "recorded"), key=lambda r: (int(r["issued_ms"]), r["id"])):
            if total <= cap:
                break
            changed, freed, nbytes = _drop_payloads(base, r["path"], "thinned", KEPT_PAYLOADS)
            if changed:
                r["status"] = "thinned"
                changes.append(("thinned", nbytes, r["id"]))
                out["by_cap"] += 1
                out["freed_bytes"] += freed
                total -= freed
    _set_status(base, changes)
    out["bytes"] = int(total)
    out["over_cap"] = bool(cap > 0 and total > cap)
    if out["by_age"] or out["by_cap"]:
        log.info("ledger: thinned %d records by age and %d for the cap; freed %d bytes", out["by_age"], out["by_cap"],
                 out["freed_bytes"])
    if out["over_cap"]:
        log.warning("ledger: still over its cap after thinning (%d of %d bytes); the small records are kept", total, cap)
    return out


def remove_provider(provider: str, now: int | None = None) -> dict:
    """Removal by provider (a licence change): every record whose ``providers`` names ``provider`` is marked
    ``removed`` and loses all its payload files; ``record.json`` stays, so the id is never recorded again, and the
    lists and ``GET /api/ledger/{id}`` hide it. One line is appended to ``removed.jsonl``. Returns that line."""
    base = root()
    now = now_ms() if now is None else int(now)
    provider = str(provider).strip()
    line = {"at_ms": now, "provider": provider, "records": 0, "bytes": 0}
    if not provider or not (base / INDEX_NAME).is_file():
        return line
    changes: list[tuple[str, int, str]] = []
    for r in index_rows(base):
        if provider not in r["providers"] or r["status"] == "removed":
            continue
        changed, freed, nbytes = _drop_payloads(base, r["path"], "removed", frozenset())
        if changed:
            changes.append(("removed", nbytes, r["id"]))
            line["records"] += 1
            line["bytes"] += freed
    _set_status(base, changes)
    with open(base / REMOVED_NAME, "ab") as fh:
        fh.write(orjson.dumps(line) + b"\n")
    log.info("ledger: removed %d records of provider %s (%d bytes)", line["records"], provider, line["bytes"])
    return line


def removals() -> list[dict]:
    """The lines of ``removed.jsonl`` (oldest first); [] when there is none."""
    try:
        raw = (root() / REMOVED_NAME).read_bytes()
    except OSError:
        return []
    out = []
    for ln in raw.splitlines():
        try:
            d = orjson.loads(ln)
        except orjson.JSONDecodeError:
            continue
        if isinstance(d, dict):
            out.append(d)
    return out


def status_counts() -> dict:
    """For ``ledger status``: records and bytes by (hazard, mode) and by status (removed records included)."""
    rows = index_rows()
    by_mode: dict[tuple[str, str], list[int]] = {}
    by_status: dict[str, int] = {}
    for r in rows:
        by_status[r["status"]] = by_status.get(r["status"], 0) + 1
        if r["status"] == "removed":
            continue
        k = (r["hazard"], r["mode"])
        cell = by_mode.setdefault(k, [0, 0])
        cell[0] += 1
        cell[1] += int(r["bytes"])
    return {"by_mode": {f"{h}/{m}": {"records": v[0], "bytes": v[1]} for (h, m), v in sorted(by_mode.items())},
            "by_status": dict(sorted(by_status.items()))}
