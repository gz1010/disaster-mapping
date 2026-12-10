"""Shadow first: the promotion log ``promotions.jsonl`` (PLAN-7 3.5, D2; ``benchmark-validation.md`` 5.7).

One JSON line ``{"at_ms", "model_id", "from_status", "to_status", "app_version", "reason"}`` per **allowed** registry
model when its status first appears in the log, and again each time the registry's status changes in code. A model
that is not allowed never gets a line (D1). Lines are only appended, never rewritten.

Moving a model on from ``shadow`` is written down now and done by hand: at least 30 scored forecasts on at least 5
fires, at least as good as the model in use on the same cases, and the project owner's approval (the model cards say
so). Then its registry row's ``status`` changes, and the next :func:`sync` appends the line.
"""

from __future__ import annotations

import logging
import threading
from pathlib import Path

import orjson

from .. import config
from ..contracts import PromotionEntry, validate_strict
from ..timeutil import now_ms
from ..weather import registry
from . import store

log = logging.getLogger(__name__)

# The reason of a model's first line. Brief 7 started the record: a model in testing then was added in brief 7 (AIFS,
# RRFS); the others were in use already. A later brief that adds a model updates NEW_MODEL_REASON.
NEW_MODEL_REASON = "Added in brief 7"
FIRST_REASON = "In use when the forecast record started (brief 7)"
CHANGE_REASON = "Status changed in the weather-model table"
PROMOTION_RULE = (
    "A model in testing moves on only after at least 30 checked forecasts on at least 5 fires, if it does at least as "
    "well as the model in use on the same cases, and with the project owner's approval."
)

_lock = threading.Lock()


def path() -> Path:
    return store.root() / store.PROMOTIONS_NAME


def read() -> list[dict]:
    """Every valid line, in file order (a damaged line is skipped)."""
    try:
        raw = path().read_bytes()
    except OSError:
        return []
    out = []
    for line in raw.splitlines():
        if not line.strip():
            continue
        try:
            d = orjson.loads(line)
        except orjson.JSONDecodeError:
            continue
        if isinstance(d, dict) and d.get("model_id") and d.get("to_status") in registry.STATUS_RANK:
            out.append(d)
    return out


def current(lines: list[dict] | None = None) -> dict[str, str]:
    """model id -> the status of its last line."""
    out: dict[str, str] = {}
    for d in read() if lines is None else lines:
        out[str(d["model_id"])] = str(d["to_status"])
    return out


def sync(now: int | None = None) -> list[dict]:
    """Append a line for every allowed model whose registry status is not the log's last one; returns those lines."""
    now = now_ms() if now is None else int(now)
    with _lock:
        cur = current()
        new = []
        for m in registry.models():                      # allowed rows only (D1)
            last = cur.get(m.id)
            if last == m.status:
                continue
            reason = (NEW_MODEL_REASON if m.status == "shadow" else FIRST_REASON) if last is None else CHANGE_REASON
            entry = {"at_ms": now, "model_id": m.id, "from_status": last, "to_status": m.status,
                     "app_version": str(config.VERSION), "reason": reason}
            validate_strict(PromotionEntry, entry)
            new.append(entry)
        if new:
            p = path()
            p.parent.mkdir(parents=True, exist_ok=True)
            with open(p, "ab") as f:
                f.write(b"".join(orjson.dumps(e) + b"\n" for e in new))
            log.info("ledger: promotions.jsonl: %s", ", ".join(f"{e['model_id']} -> {e['to_status']}" for e in new))
        return new


def history(model_id: str, lines: list[dict] | None = None) -> list[dict]:
    """The ``PromotionEntry`` dicts of one model, oldest first (allowed models only)."""
    if registry.find(model_id) is None:
        return []
    keys = ("at_ms", "model_id", "from_status", "to_status", "app_version", "reason")
    return [{k: d.get(k) for k in keys} for d in (read() if lines is None else lines) if d.get("model_id") == model_id]
