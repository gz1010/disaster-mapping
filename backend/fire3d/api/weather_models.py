"""Brief 7 weather-model routes (PLAN-7 4.4, CONTRACT 18.2): ``GET /api/weather-models``, ``/api/incidents/{id}/
model-compare`` and ``/api/incidents/{id}/fire-weather-outlook``.

Mounted by ``api/app.py`` (backend-foundations, brief 7 M1) as an empty router; backend-ai-weather adds the routes
here and never edits ``app.py``. Every model it serves or lists comes from ``fire3d.weather.registry`` (allowed rows
only, PLAN-7 D1).

* ``GET /api/weather-models``: one ``WeatherModelInfo`` per allowed registry row (credit year from ``served_ms``),
  ``anchor_order`` and ``served_ms``; ``Cache-Control: public, max-age=3600``.
* ``GET /api/incidents/{id}/model-compare``: ``ModelCompareResponse`` (:mod:`fire3d.weather.compare`). 404 as
  ``/api/incidents/{id}`` for an invalid or unknown id and for a fire without a bundle; a historical bundle answers 200
  ``state "live_only"`` (no request); a fixture bundle answers synthetic values (no request); a live bundle costs one
  fetch per 6 hours (4 Open-Meteo requests, plus RRFS only when HRRR has no forecast hours). ``no-cache``.
* ``GET /api/incidents/{id}/fire-weather-outlook``: ``FireWeatherOutlookResponse`` (:mod:`fire3d.weather.outlook`),
  from the same fetch, with the same rules.

A provider failure is never an HTTP error: the answer is 200 with ``state "unavailable"`` (or a model's own
``state "unavailable"``) and a plain-words reason. Route functions are plain ``def`` (FastAPI runs them in its
threadpool, so a fetch never blocks the event loop).
"""

from __future__ import annotations

import logging
from pathlib import Path

import orjson
from fastapi import APIRouter, HTTPException
from fastapi.responses import Response

from .. import bundle, config
from ..contracts import FireWeatherOutlookResponse, ModelCompareResponse, WeatherModelsResponse, dump, validate_strict
from ..timeutil import now_ms
from ..weather import compare, outlook, registry

log = logging.getLogger(__name__)

router = APIRouter(tags=["weather-models"])

MODELS_CACHE = "public, max-age=3600"
NO_CACHE = "no-cache"


def _json(obj: dict, cache: str) -> Response:
    return Response(orjson.dumps(obj, option=orjson.OPT_SERIALIZE_NUMPY), media_type="application/json",
                    headers={"Cache-Control": cache})


def weather_models_answer(served_ms: int | None = None) -> dict:
    """The ``WeatherModelsResponse`` dict: allowed rows only, credits dated by ``served_ms``."""
    served = now_ms() if served_ms is None else int(served_ms)
    return {"models": [registry.info(m.id, served) for m in registry.models()], "anchor_order": registry.anchor_order(),
            "served_ms": served}


@router.get("/api/weather-models")
def weather_models() -> Response:
    doc = dump(validate_strict(WeatherModelsResponse, weather_models_answer()))
    return _json(doc, MODELS_CACHE)


def _bundle(incident_id: str) -> tuple[Path, dict]:
    """The bundle folder and manifest of an incident; 404 as ``GET /api/incidents/{id}`` otherwise."""
    try:
        bdir = bundle.bundle_dir(incident_id)
    except ValueError:
        raise HTTPException(status_code=404, detail=f"unknown incident {incident_id!r}") from None
    try:
        m = bundle.load_manifest(bdir) if bdir.is_dir() else None
    except (OSError, ValueError) as e:
        log.warning("model routes: unreadable manifest in %s: %s", bdir.name, config.mask_secrets(str(e)))
        m = None
    if not isinstance(m, dict) or "grid" not in m:
        raise HTTPException(status_code=404, detail=f"no bundle for incident {incident_id!r}")
    return bdir, m


@router.get("/api/incidents/{incident_id}/model-compare")
def model_compare(incident_id: str) -> Response:
    bdir, m = _bundle(incident_id)
    if not compare.is_live(m):
        doc = compare.live_only_compare(incident_id, m)
    else:
        doc = compare.compare_response(compare.get_fetch(incident_id, bdir, m))
    return _json(dump(validate_strict(ModelCompareResponse, doc)), NO_CACHE)


@router.get("/api/incidents/{incident_id}/fire-weather-outlook")
def fire_weather_outlook(incident_id: str) -> Response:
    bdir, m = _bundle(incident_id)
    if not compare.is_live(m):
        doc = outlook.live_only_outlook(incident_id, m)
    else:
        doc = outlook.outlook_response(compare.get_fetch(incident_id, bdir, m))
    return _json(dump(validate_strict(FireWeatherOutlookResponse, doc)), NO_CACHE)
