"""Brief 7 weather-model routes (PLAN-7 4.4, CONTRACT 18.2): ``GET /api/weather-models``, ``/api/incidents/{id}/
model-compare`` and ``/api/incidents/{id}/fire-weather-outlook``.

Mounted by ``api/app.py`` (backend-foundations, brief 7 M1) as an empty router; backend-ai-weather adds the routes
here and never edits ``app.py``. Every model it serves or lists comes from ``fire3d.weather.registry`` (allowed rows
only, PLAN-7 D1)."""

from __future__ import annotations

from fastapi import APIRouter

router = APIRouter()
