"""The weather-model registry (brief 7, PLAN-7 3.1, CONTRACT 18.0): the one place that names a weather model.

One frozen :class:`WeatherModel` row per model. Everything else in the backend reads this table instead of spelling a
model id: the Open-Meteo source (``sources/weather.py``: which ``models=`` to ask, member counts, the anchor order),
the forecast members (``build/weather_bundle.py``), the fire run (``spread/ensemble.py``: valid ensembles, the
``"auto"`` choice, the run's ``drivers`` and ``anchor``), the command line and validation choices, and the API.

* **Ids.** Ensemble ids keep the Open-Meteo-shaped ids already stored in bundles and run ids; anchors are ``hrrr``,
  ``rrfs_conus`` and the GFS fill ``gfs_seamless`` (PLAN-7 D1). ``provider_model`` is the Open-Meteo ``models=`` token.
* **Allowed rows only.** Six rows ship, all allowed. A model the project may not use (WeatherNext or any Google data,
  BRIEF-7 decision 1a) has no row. The ``allowed`` / ``not_allowed_reason`` fields stay so a later decision has a
  place; every function here defaults to ``allowed_only=True``, and nothing serves, lists or requests a not-allowed
  row (tested with a fake row added in memory: ``tests/test_weather_registry.py``).
* **Statuses** (D2): ``shadow`` < ``shown`` < ``default``. A shadow model's output carries "In testing: not yet
  scored", never appears in Public, and its run is never the run a view opens by default (D16). A run or record with
  several models takes the lowest status (:func:`lowest_status`).
* **Credits.** NOAA rows credit NOAA NCEP via Open-Meteo (CC BY 4.0; Open-Meteo's licence page read 2026-12-10:
  "API data are offered under Attribution 4.0 International (CC BY 4.0)"). The ECMWF credit holds ``{year}``, filled
  in with the UTC year of the run's issue time or the answer's ``served_ms`` (N4); its wording follows ECMWF's
  open-data page and terms of use (read 2026-12-10, backend-ai-weather).

``contracts.EnsembleKind`` stays a ``Literal`` (pydantic needs one); a test holds it, and the TypeScript literal,
equal to :func:`ensemble_ids` plus ``perturbed`` and ``none``.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Iterable, Literal

from ..timeutil import ms_to_dt, now_ms

Family = Literal["physics", "ai"]
Role = Literal["anchor", "fill", "ensemble"]
Status = Literal["shadow", "shown", "default"]

STATUS_RANK: dict[str, int] = {"shadow": 0, "shown": 1, "default": 2}
NOT_ENSEMBLE_KINDS: tuple[str, ...] = ("perturbed", "none")   # ensemble kinds that are not weather models

OPEN_METEO = "open-meteo"
OPEN_METEO_URL = "https://open-meteo.com/"
OPEN_METEO_TERMS = "https://open-meteo.com/en/licence"
ECMWF_URL = "https://www.ecmwf.int/"
ECMWF_TERMS = "https://www.ecmwf.int/en/forecasts/datasets/open-data"
TERMS_CHECKED = "2026-12-10"            # Open-Meteo's licence page and model pages, read by backend-foundations
# ECMWF's open-data page and its "Use of data accessed via this service" terms (apps.ecmwf.int/datasets/licences/
# general/), read by backend-ai-weather (R16): IFS and AIFS open data are CC BY 4.0 under the ECMWF Terms of Use
ECMWF_TERMS_CHECKED = "2026-12-10"


def _noaa_credit(what: str) -> str:
    return f"NOAA NCEP {what}, via Open-Meteo.com (CC BY 4.0)"


# PLAN-7 6.1. {year}: the UTC year of the run's issue time or the answer's served_ms (N4). Checked on ECMWF's pages
# on 2026-12-10 (backend-ai-weather, R16): the data-product attribution there is the copyright line with "[year]",
# "Source: www.ecmwf.int", the CC BY 4.0 statement and link, the liability sentence and a note on modifications, as
# below; its Terms of Use also ask that results show they are "based on data and products of the European Centre for
# Medium-Range Weather Forecasts (ECMWF)", so that sentence follows the source line (the one addition to PLAN-7 6.1).
ECMWF_CREDIT = (
    "© {year} European Centre for Medium-Range Weather Forecasts (ECMWF). Source: www.ecmwf.int. These forecasts are "
    "based on data and products of the European Centre for Medium-Range Weather Forecasts (ECMWF). This data is "
    "published under a Creative Commons Attribution 4.0 International (CC BY 4.0). "
    "https://creativecommons.org/licenses/by/4.0/. ECMWF does not accept any liability whatsoever for any error or "
    "omission in the data, their availability, or for any loss or damage arising from their use. Modified: filled in "
    "to hourly by Open-Meteo.com and cut to the fire area by Disaster Mapping. Weather data by Open-Meteo.com."
)
DEFAULT_TESTED_NOTE = "Not yet tested with this fire model."


@dataclass(frozen=True)
class WeatherModel:
    """One registry row: the fields of ``contracts.WeatherModelInfo`` plus the backend-only ones below."""

    id: str
    label: str                          # "ECMWF AIFS 51 (AI)"
    short_label: str                    # "AIFS"
    long_label: str                     # "ECMWF AIFS ensemble, 51 runs (AI model)"
    issuer: str
    family: Family
    role: Role
    members: int
    grid_km: float
    step_h: int                         # the model's own time step; Open-Meteo fills the hours between
    reach_h: int
    provider: str                       # "open-meteo"
    provider_model: str                 # the Open-Meteo ``models=`` token
    credit: str                         # may hold {year}
    credit_url: str
    terms_url: str
    terms_checked: str
    status: Status
    note: str | None
    has_gusts: bool                     # the series the app fetches from this model include gusts
    history_days: int | None            # what the provider keeps (None = an archive exists)
    needs_secret: str | None = None     # None for every row (a key would be a config.SECRETS row first)
    allowed: bool = True                # False: listed nowhere, never requested, never selectable (D1)
    not_allowed_reason: str | None = None
    tested_note: str | None = None      # the model card's "Tested on" when it differs from DEFAULT_TESTED_NOTE

    @property
    def selectable(self) -> bool:
        """May be chosen as a fire-forecast ensemble."""
        return self.role == "ensemble" and self.allowed


# PLAN-7 3.1 (rows) and 6.1 (long labels, notes, credits), verbatim. Order: anchors in fallback order, the fill, then
# the ensembles. RRFS's "in service since Nov 3, 2026" and HRRR's note follow the planner's 2026-12-10 checks.
ROWS: tuple[WeatherModel, ...] = (
    WeatherModel(
        id="hrrr", label="NOAA HRRR (3 km)", short_label="HRRR",
        long_label="NOAA HRRR, 3 km, hourly (physics-based model)",
        issuer="NOAA / NWS (NCEP)", family="physics", role="anchor", members=1, grid_km=3.0, step_h=1, reach_h=48,
        provider=OPEN_METEO, provider_model="gfs_hrrr", credit=_noaa_credit("HRRR"), credit_url=OPEN_METEO_URL,
        terms_url=OPEN_METEO_TERMS, terms_checked=TERMS_CHECKED, status="default",
        note=("NOAA's 3 km weather model, about 48 hours ahead. The fire forecast uses it for its first hours. "
              "Open-Meteo says this feed will end when NOAA releases RRFS version 2 (checked Dec 10, 2026)."),
        has_gusts=True, history_days=None,
        tested_note=("Tested with this fire model on 15 past fires of 2025, using archived HRRR forecasts "
                     "(docs/validation.md)."),
    ),
    WeatherModel(
        id="rrfs_conus", label="NOAA RRFS (3 km)", short_label="RRFS",
        long_label="NOAA RRFS, 3 km, hourly (physics-based model)",
        issuer="NOAA / NWS (NCEP)", family="physics", role="anchor", members=1, grid_km=3.0, step_h=1, reach_h=84,
        provider=OPEN_METEO, provider_model="ncep_rrfs_conus", credit=_noaa_credit("RRFS"), credit_url=OPEN_METEO_URL,
        terms_url=OPEN_METEO_TERMS, terms_checked=TERMS_CHECKED, status="shadow",
        note=("NOAA's newer 3 km weather model, in service since Nov 3, 2026, 84 hours ahead. Used only when HRRR "
              "has no data. Not yet tested with this fire model."),
        # Open-Meteo has no RRFS archive (its Historical Forecast table has no RRFS row, 2026-12-10): only the
        # forecast host's past days (past_days at most 92).
        has_gusts=True, history_days=92,
    ),
    WeatherModel(
        id="gfs_seamless", label="NOAA GFS (13 km)", short_label="GFS",
        long_label="NOAA GFS, about 13 km (physics-based model)",
        issuer="NOAA / NWS (NCEP)", family="physics", role="fill", members=1, grid_km=13.0, step_h=1, reach_h=384,
        provider=OPEN_METEO, provider_model="gfs_seamless", credit=_noaa_credit("GFS"), credit_url=OPEN_METEO_URL,
        terms_url=OPEN_METEO_TERMS, terms_checked=TERMS_CHECKED, status="default",
        note="Fills the hours after the 3 km forecast ends.",
        has_gusts=True, history_days=None,
    ),
    WeatherModel(
        id="gfs025", label="GFS 31", short_label="GFS",
        long_label="NOAA GFS ensemble, 31 runs (physics-based model)",
        issuer="NOAA / NWS (NCEP)", family="physics", role="ensemble", members=31, grid_km=25.0, step_h=3, reach_h=240,
        provider=OPEN_METEO, provider_model="gfs025", credit=_noaa_credit("GFS ensemble"), credit_url=OPEN_METEO_URL,
        terms_url=OPEN_METEO_TERMS, terms_checked=TERMS_CHECKED, status="default",
        note=("Boxes of about 25 km, 3-hourly steps filled in to hourly by Open-Meteo. Weather services keep it for "
              "about 90 days."),
        has_gusts=False, history_days=90,
    ),
    WeatherModel(
        id="ecmwf_ifs025", label="ECMWF 51", short_label="ECMWF",
        long_label="ECMWF IFS ensemble, 51 runs (physics-based model)",
        issuer="ECMWF", family="physics", role="ensemble", members=51, grid_km=25.0, step_h=3, reach_h=360,
        provider=OPEN_METEO, provider_model="ecmwf_ifs025", credit=ECMWF_CREDIT, credit_url=ECMWF_URL,
        terms_url=ECMWF_TERMS, terms_checked=ECMWF_TERMS_CHECKED, status="shown",
        note=("Boxes of about 25 km, 3-hourly steps filled in to hourly by Open-Meteo. Weather services keep it for "
              "about 90 days."),
        has_gusts=False, history_days=90,
    ),
    WeatherModel(
        id="ecmwf_aifs025", label="ECMWF AIFS 51 (AI)", short_label="AIFS",
        long_label="ECMWF AIFS ensemble, 51 runs (AI model)",
        issuer="ECMWF", family="ai", role="ensemble", members=51, grid_km=25.0, step_h=6, reach_h=360,
        provider=OPEN_METEO, provider_model="ecmwf_aifs025", credit=ECMWF_CREDIT, credit_url=ECMWF_URL,
        terms_url=ECMWF_TERMS, terms_checked=ECMWF_TERMS_CHECKED, status="shadow",
        note=("Another model, experimental: ECMWF's AI weather model. Boxes of about 25 km. It computes every 6 hours; "
              "Open-Meteo fills in the hours between. No gusts."),
        has_gusts=False, history_days=90,
    ),
)


class UnknownModel(KeyError):
    """An id (or provider token) that is not an allowed registry row."""


# ---------------------------------------------------------------------------------------------------------------
# Lookups (every one reads ROWS at call time, so a test can add a fake row in memory)
# ---------------------------------------------------------------------------------------------------------------
def models(allowed_only: bool = True) -> list[WeatherModel]:
    """Every row in table order; not-allowed rows only when ``allowed_only`` is False."""
    return [m for m in ROWS if m.allowed or not allowed_only]


def find(model_id: str, allowed_only: bool = True) -> WeatherModel | None:
    """The row of ``model_id``, or None."""
    for m in models(allowed_only):
        if m.id == model_id:
            return m
    return None


def get(model_id: str, allowed_only: bool = True) -> WeatherModel:
    """The row of ``model_id``; :class:`UnknownModel` when there is none (or it is not allowed)."""
    m = find(model_id, allowed_only)
    if m is None:
        raise UnknownModel(f"unknown weather model {model_id!r} (use one of {', '.join(m.id for m in models())})")
    return m


def ids(role: Role | None = None, allowed_only: bool = True) -> list[str]:
    return [m.id for m in models(allowed_only) if role is None or m.role == role]


def ensemble_ids(allowed_only: bool = True) -> tuple[str, ...]:
    """The ensemble ids a fire run may use, in table order (``contracts.EnsembleKind`` minus perturbed / none)."""
    return tuple(ids("ensemble", allowed_only))


def ensemble_kinds() -> tuple[str, ...]:
    """Every valid ``ForecastWeather.ensemble``: the allowed ensemble ids plus ``perturbed`` and ``none``."""
    return ensemble_ids() + NOT_ENSEMBLE_KINDS


def is_ensemble(model_id: str) -> bool:
    """True for an allowed ensemble row (``perturbed`` / ``none`` are not weather models)."""
    return model_id in ensemble_ids()


def anchor_ids() -> list[str]:
    """The 3 km anchors in fallback order (HRRR, then RRFS)."""
    return ids("anchor")


def fill_id() -> str:
    """The model that fills the hours after the anchors end (GFS seamless); the last anchor fallback too."""
    fills = ids("fill")
    if not fills:
        raise UnknownModel("the registry has no fill model")
    return fills[0]


def anchor_order() -> list[str]:
    """Anchors in fallback order, then the fill: ``["hrrr", "rrfs_conus", "gfs_seamless"]`` today."""
    return anchor_ids() + [fill_id()]


def members(model_id: str) -> int:
    return get(model_id).members


def provider_model(model_id: str) -> str:
    """The Open-Meteo ``models=`` token of ``model_id``."""
    return get(model_id).provider_model


def token_of(provider_token: str) -> str | None:
    """Provider token back to a registry id (``gfs_hrrr`` -> ``hrrr``); None for a token outside the table."""
    for m in models():
        if m.provider_model == provider_token:
            return m.id
    return None


def anchor_from_source(source: str) -> str:
    """The anchor a provenance string implies, for results that carry no ``anchor`` key (older files, other sources):
    the last 3 km anchor whose token appears (a fallback anchor is only fetched when the first one is empty), else the
    fill when its token appears, else the first anchor (older runs were HRRR-anchored)."""
    found = {token_of(tok) for tok in re.split(r"[:+ ()]", str(source or "")) if tok}
    present = [a for a in anchor_ids() if a in found]
    if present:
        return present[-1]
    if fill_id() in found:
        return fill_id()
    return anchor_ids()[0]


def default_ensemble(mode: str) -> str:
    """What ``"auto"`` means: the first ``default``-status ensemble for a live bundle (GFS 31 today), ``perturbed``
    for a historical one (Open-Meteo's ensembles keep about 90 days)."""
    if mode != "live":
        return "perturbed"
    for m in models():
        if m.role == "ensemble" and m.status == "default":
            return m.id
    return "perturbed"


def label(model_id: str) -> str:
    return get(model_id).label


def status_rank(status: str) -> int:
    """shadow 0, shown 1, default 2."""
    return STATUS_RANK[status]


def lowest_status(model_ids: Iterable[str]) -> Status | None:
    """The lowest registry status among ``model_ids`` (D2: an AIFS driver with the HRRR anchor gives ``shadow``);
    ids outside the table are skipped; None when none is known."""
    found = [find(i) for i in model_ids]
    stats = [m.status for m in found if m is not None]
    if not stats:
        return None
    return min(stats, key=status_rank)


def is_shadow(model_id: str) -> bool:
    """True for a registry model whose status is ``shadow`` (AIFS, the RRFS anchor)."""
    m = find(model_id)
    return m is not None and m.status == "shadow"


def credit(model_id: str, at_ms: int | None = None) -> str:
    """The credit line with ``{year}`` filled in (the UTC year of ``at_ms``, default now)."""
    year = ms_to_dt(int(now_ms() if at_ms is None else at_ms)).year
    return get(model_id).credit.replace("{year}", str(year))


# ---------------------------------------------------------------------------------------------------------------
# Contract dicts
# ---------------------------------------------------------------------------------------------------------------
def info(model_id: str, now: int | None = None) -> dict:
    """The ``contracts.WeatherModelInfo`` dict of an allowed row (credit year from ``now``)."""
    m = get(model_id)
    return {
        "id": m.id, "label": m.label, "short_label": m.short_label, "long_label": m.long_label, "issuer": m.issuer,
        "family": m.family, "role": m.role, "members": m.members, "grid_km": float(m.grid_km), "step_h": m.step_h,
        "reach_h": m.reach_h, "provider": m.provider, "credit": credit(m.id, now), "credit_url": m.credit_url,
        "terms_url": m.terms_url, "terms_checked": m.terms_checked, "status": m.status, "selectable": m.selectable,
        "note": m.note, "has_gusts": m.has_gusts, "history_days": m.history_days,
    }


def driver(model_id: str, issued_ms: int, init_ms: int | None = None) -> dict:
    """The ``contracts.ForecastDriver`` dict of ``model_id`` for a run issued at ``issued_ms`` (status as of now)."""
    m = get(model_id)
    return {"id": m.id, "label": m.label, "family": m.family, "issuer": m.issuer, "members": m.members,
            "grid_km": float(m.grid_km), "step_h": m.step_h, "status": m.status, "credit": credit(m.id, issued_ms),
            "credit_url": m.credit_url, "init_ms": None if init_ms is None else int(init_ms)}
