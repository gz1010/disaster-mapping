"""Fixed user-facing strings about weather models (brief 7, PLAN-7 6.1, verbatim; CONTRACT 18.2 and 18.6).

Run warnings go into ``ForecastManifest.warnings`` (the run's own list, never merged with official information); the
comparison reasons go into ``CompareModel.reason`` / ``ModelCompareResponse.reason``. Plain English for a newcomer:
model output is experimental, "another model" for the AI model, never "better" or "safe". Model names come from the
registry labels, never spelled here.
"""

from __future__ import annotations

# --- the anchor fallback (sources/weather.py, PLAN-7 3.2; backend-foundations) ------------------------------------
ANCHOR_RRFS_USED = ("NOAA HRRR returned no forecast hours, so NOAA RRFS (3 km) was used in its place for the first "
                    "hours. RRFS has not been tested with this fire model yet.")
ANCHOR_RRFS_AFTER_ERROR = ("Open-Meteo refused the request for NOAA HRRR, so NOAA RRFS (3 km) was used in its place "
                           "for the first hours. RRFS has not been tested with this fire model yet.")
ANCHOR_GFS_ONLY = ("Neither NOAA HRRR nor NOAA RRFS returned forecast hours, so NOAA GFS (about 13 km) was used. The "
                   "model's tests used HRRR; expect a coarser picture.")
ANCHOR_WARNINGS = (ANCHOR_RRFS_USED, ANCHOR_RRFS_AFTER_ERROR, ANCHOR_GFS_ONLY)

# --- AIFS runs (backend-ai-weather, PLAN-7 3.4) --------------------------------------------------------------------
AIFS_NOTE = ("Weather from ECMWF AIFS, another model, experimental: an AI weather model with about 25 km boxes and "
             "6-hourly steps filled in to hourly. In testing: not yet scored.")
# only when a fire run's window starts before the ensemble's first value (critique F18). {time} is the fire's local
# time ("Dec 10, 00:00 PST"); {n} the hours held. The _RAW variant (backend-ai-weather) is used when the 3 km anchor
# had none of those hours, so the members were not shifted onto it there.
ENSEMBLE_PAST_HELD = ("{label} has no values before {time}. For the {n} hours before that, its runs repeat their "
                      "first hour, shifted onto NOAA's 3 km weather.")
ENSEMBLE_PAST_HELD_RAW = "{label} has no values before {time}. For the {n} hours before that, its runs repeat their first hour."
# backend-ai-weather fix (review R1): the reason a fire run does NOT use an ensemble whose first value comes after the
# run's own start (a back-test): its runs would repeat their first hour over forecast hours, not only the spin-up. It
# goes into the usual "{label} ensemble unavailable ({reason}); using N perturbed members instead" warning.
ENSEMBLE_STARTS_AFTER_RUN = "its values begin at {time}, after this run's start at {start}"

# --- comparison and outlook reasons (backend-ai-weather, PLAN-7 3.4); quota: sources.weather.quota_message ---------
COMPARE_LIVE_ONLY = ("Model comparison is for live fires only: weather services keep these forecasts for about 90 "
                     "days.")
COMPARE_MODEL_UNAVAILABLE = "{label}: no data could be fetched just now."
COMPARE_OUT_OF_REACH = "{label} reaches {reach_h} hours ahead; later hours are empty."
# backend-ai-weather fix (review R5): the 3 km anchor answered but had no forecast hours (not a passing failure;
# Open-Meteo has announced the end of HRRR). The _REPLACED variant when the next 3 km anchor is shown instead.
COMPARE_ANCHOR_EMPTY = "{label} returned no forecast hours."
COMPARE_ANCHOR_REPLACED = "{label} returned no forecast hours; {other} is shown in its place."
# backend-ai-weather additions (not in PLAN-7 6.1; contract7/backend-ai-weather.md): the outlook's own live-only
# sentence, every model failing at once, and the app's own daily request budget (config.OPEN_METEO_DAILY_SOFT_CAP)
OUTLOOK_LIVE_ONLY = ("The model fire-weather outlook is for live fires only: weather services keep these forecasts for "
                     "about 90 days.")
COMPARE_ALL_UNAVAILABLE = "No weather model data could be fetched just now. Try again in a few minutes."
COMPARE_BUDGET = ("Disaster Mapping's daily budget of weather requests is used up; model data return after the reset "
                  "(00:00 UTC).")


def ensemble_past_held(label: str, time: str, n: int) -> str:
    return ENSEMBLE_PAST_HELD.format(label=label, time=time, n=int(n))


def ensemble_past_held_raw(label: str, time: str, n: int) -> str:
    return ENSEMBLE_PAST_HELD_RAW.format(label=label, time=time, n=int(n))


def ensemble_starts_after_run(time: str, start: str) -> str:
    return ENSEMBLE_STARTS_AFTER_RUN.format(time=time, start=start)


def compare_anchor_empty(label: str, other: str | None = None) -> str:
    """``COMPARE_ANCHOR_REPLACED`` when ``other`` (the next anchor's label) is shown instead, else
    ``COMPARE_ANCHOR_EMPTY``."""
    if other:
        return COMPARE_ANCHOR_REPLACED.format(label=label, other=other)
    return COMPARE_ANCHOR_EMPTY.format(label=label)


def compare_model_unavailable(label: str) -> str:
    return COMPARE_MODEL_UNAVAILABLE.format(label=label)


def compare_out_of_reach(label: str, reach_h: int) -> str:
    return COMPARE_OUT_OF_REACH.format(label=label, reach_h=int(reach_h))
