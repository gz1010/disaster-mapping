"""Model cards (PLAN-7 6.4, D1, D2): one card for the fire spread model and one per **allowed** weather-model row.

The fire model's text is fixed here (PLAN-7 6.4). Weather cards are built from the registry rows' own fields, so this
module names no weather model: the title is the row's ``long_label``, the maker its ``issuer``, "what it does" its
``note``; the known limits are worded from its grid, time step, reach, gusts and how long it is kept, plus one sentence
for any row of the ``ai`` family. A row that is not allowed never gets a card.
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from ..weather import registry
from . import promotions

FIRE_CARD_ID = "fire_spread"
FIRE_TITLE = "Fire spread model (pyretechnics)"
FIRE_MAKER = ("Spatial Informatics Group's open-source pyretechnics library (Eclipse Public License 2.0), run by "
              "Disaster Mapping")
FIRE_WHAT = ("Simulates how a fire grows with wind, slope and fuels, 31 to 51 times with slightly different weather, "
             "and counts how many runs reach each spot.")
FIRE_INPUTS = ["Terrain (USGS 3DEP)", "Fuels and canopy (LANDFIRE)", "Weather (NOAA HRRR, then an ensemble)",
               "The fire's mapped area and satellite heat detections at the start"]
FIRE_TESTED_ON = ("15 past fires in 2025 in seven of ten regions, with archived HRRR weather (docs/validation.md)")
FIRE_LIMITS = ["Firefighting is not simulated.", "Embers (spotting) are off.",
               "Fire spreading through neighbourhoods is not simulated.", "Only two or three fires were tested per region.",
               "Weather boxes of 3 to 25 km smooth out ridge and valley winds."]
FIRE_LICENCE = "Eclipse Public License 2.0"
FIRE_CREDIT = "pyretechnics by Spatial Informatics Group (Eclipse Public License 2.0)"
FIRE_TERMS_URL = "https://github.com/pyregence/pyretechnics"

WEATHER_INPUTS = ["Global weather observations (ECMWF's or NOAA's own data assimilation)"]
AI_LIMIT = "AI models trained on past weather may smooth out the strongest winds; not yet checked here."
CC_BY = "CC BY 4.0"
CC_BY_LONG = "Creative Commons Attribution 4.0 (CC BY 4.0)"


def date_of(ms: int | None) -> str | None:
    """``YYYY-MM-DD`` (UTC) of a time in ms, or None."""
    if ms is None:
        return None
    return datetime.fromtimestamp(int(ms) / 1000, UTC).strftime("%Y-%m-%d")


def fire_card(backtest_generated_ms: int | None) -> dict:
    """The fire spread model's ``ModelCard`` dict (``last_tested`` from the back-test file's ``generated_ms``)."""
    return {"id": FIRE_CARD_ID, "title": FIRE_TITLE, "kind": "fire_model", "maker": FIRE_MAKER, "status": "default",
            "what": FIRE_WHAT, "inputs": list(FIRE_INPUTS), "tested_on": FIRE_TESTED_ON,
            "known_limits": list(FIRE_LIMITS), "licence": FIRE_LICENCE, "credit": FIRE_CREDIT,
            "terms_url": FIRE_TERMS_URL, "last_tested": date_of(backtest_generated_ms), "history": []}


def _km(x: float) -> str:
    return f"{x:g}"


def weather_limits(m: Any) -> list[str]:
    """Known limits worded from a registry row's fields (never from its name)."""
    out = [f"Boxes of about {_km(float(m.grid_km))} km: winds in ridges and valleys are smoothed out."]
    if int(m.step_h) > 1:
        out.append(f"It computes every {int(m.step_h)} hours; Open-Meteo fills in the hours between.")
    out.append(f"It reaches about {int(m.reach_h)} hours ahead.")
    if not m.has_gusts:
        out.append("No gusts.")
    if m.history_days:
        out.append(f"Weather services keep it for about {int(m.history_days)} days, so later checks need a copy saved "
                   "at the time.")
    if m.family == "ai":
        out.append(AI_LIMIT)
    return out


def weather_card(m: Any, now: int, lines: list[dict], backtest_generated_ms: int | None) -> dict:
    """One allowed registry row's ``ModelCard`` dict. ``last_tested`` is the back-test date for a row whose card says
    it was tested with the fire model (``tested_note``), else None ("Not yet")."""
    credit = registry.credit(m.id, now)
    return {"id": m.id, "title": m.long_label, "kind": "weather_model", "maker": m.issuer, "status": m.status,
            "what": m.note or m.long_label, "inputs": list(WEATHER_INPUTS),
            "tested_on": m.tested_note or registry.DEFAULT_TESTED_NOTE, "known_limits": weather_limits(m),
            "licence": CC_BY_LONG if CC_BY in credit else credit, "credit": credit, "terms_url": m.terms_url,
            "last_tested": date_of(backtest_generated_ms) if m.tested_note else None,
            "history": promotions.history(m.id, lines)}


def model_cards(now: int, backtest_generated_ms: int | None, *, lines: list[dict] | None = None) -> list[dict]:
    """The fire card, then one card per allowed weather row in registry order (D1)."""
    lines = promotions.read() if lines is None else lines
    return [fire_card(backtest_generated_ms),
            *(weather_card(m, now, lines, backtest_generated_ms) for m in registry.models())]
