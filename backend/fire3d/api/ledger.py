"""Brief 7 forecast-ledger routes (PLAN-7 4.4, CONTRACT 18.2): ``GET /api/scorecard``, ``/api/ledger`` and
``/api/ledger/{record_id:path}``.

Mounted by ``api/app.py`` (backend-foundations, brief 7 M1) as an empty router; backend-ledger adds the routes here
and never edits ``app.py``. All three only read the ledger (nothing is written on a GET), answer with an empty or
missing ledger and with ``FIRE3D_LEDGER=0``, and are sent with ``Cache-Control: no-cache``.
"""

from __future__ import annotations

import logging
from typing import Literal

import orjson
from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import Response

from ..contracts import LedgerListResponse, LedgerRecord, Scorecard, validate_strict
from ..ledger import scorecard, store
from ..timeutil import now_ms

log = logging.getLogger(__name__)

router = APIRouter()

NO_CACHE = "no-cache"


def _json(obj: dict) -> Response:
    return Response(orjson.dumps(obj), media_type="application/json", headers={"Cache-Control": NO_CACHE})


def ledger_list_answer(filters: dict[str, str | None], limit: int = 50, cursor: str | None = None,
                       served_ms: int | None = None) -> dict:
    """The ``LedgerListResponse`` dict (ValueError for a cursor this app did not make)."""
    records, total, nxt = store.list_records(filters, limit=limit, cursor=cursor)
    return {"records": records, "total": total, "next_cursor": nxt,
            "served_ms": now_ms() if served_ms is None else int(served_ms)}


@router.get("/api/scorecard")
def get_scorecard() -> Response:
    """``Scorecard``: the 15-fire back-tests, the live ledger counts, the model cards and the ledger's size."""
    body = scorecard.scorecard_answer()
    validate_strict(Scorecard, body)
    return _json(body)


@router.get("/api/ledger")
def get_ledger(
    hazard: Literal["fire", "flood", "weather"] | None = None,
    where: str | None = Query(None, min_length=1, max_length=200),
    product: Literal["spread_ensemble", "gauge_forecast", "nwm_series", "weather_at_fire"] | None = None,
    model: str | None = Query(None, min_length=1, max_length=64),
    kind: Literal["model", "official"] | None = None,
    mode: Literal["live", "historical"] | None = None,
    limit: int = Query(50, ge=1, le=store.LIST_MAX),
    cursor: str | None = Query(None, min_length=1, max_length=512),
) -> Response:
    """``LedgerListResponse``: newest ``issued_ms`` first, each filter an exact match, removed records hidden."""
    filters = {"hazard": hazard, "where": where, "product": product, "model": model, "kind": kind, "mode": mode}
    try:
        body = ledger_list_answer(filters, limit, cursor)
    except ValueError:
        raise HTTPException(status_code=422, detail="invalid cursor") from None
    validate_strict(LedgerListResponse, body)
    return _json(body)


@router.get("/api/ledger/{record_id:path}")
def get_ledger_record(record_id: str) -> Response:
    """``LedgerRecord``; 404 for an unknown or removed id."""
    rec = store.get(record_id) if record_id and len(record_id) <= 512 else None
    if rec is None:
        raise HTTPException(status_code=404, detail="no such ledger record")
    validate_strict(LedgerRecord, rec)
    return _json(rec)
