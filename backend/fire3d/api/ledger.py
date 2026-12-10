"""Brief 7 forecast-ledger routes (PLAN-7 4.4, CONTRACT 18.2): ``GET /api/scorecard``, ``/api/ledger`` and
``/api/ledger/{record_id:path}``.

Mounted by ``api/app.py`` (backend-foundations, brief 7 M1) as an empty router; backend-ledger adds the routes here
and never edits ``app.py``."""

from __future__ import annotations

from fastapi import APIRouter

router = APIRouter()
