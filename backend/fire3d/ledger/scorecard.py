"""The Scorecard's roll-up (PLAN-7 3.5, 4.4 and 6.4; D15): ``GET /api/scorecard``.

* ``backtest``: the 15-fire back-tests from ``fire3d/data/regional_accuracy.json`` (the regional accuracy file).
* ``live``: model output recorded **live** (``mode "live"``) only: one row per selectable weather ensemble for the fire
  spread model (always listed, "Not yet tested" when empty), one row for fire runs without a weather ensemble when
  there are any, one row per weather model at the fire that has records, and one row for the National Water Model.
* ``official``: the NWS river forecasts, in their own list; never averaged with model output.
* ``historical_runs``: back-tests made in the app (fire runs of ``mode "historical"``), counted apart and never in the
  rows.

Nothing is scored in this pass (``scored`` is 0): a row with records is ``truth_not_in`` while none of its forecast
periods has ended, then ``too_few``. A number would only be shown with at least ``MIN_EVENTS`` events and
``MIN_FORECASTS`` checked forecasts behind it. Removed records are never counted; thinned ones are.

It reads the ledger and writes nothing, so it answers with an empty or missing ledger and with the ledger switched
off (``enabled: false``).
"""

from __future__ import annotations

from collections.abc import Iterable

from ..timeutil import now_ms
from ..weather import registry
from . import cards, hooks, store

MIN_EVENTS = 2
MIN_FORECASTS = 16
FIRE_PRODUCT = "spread_ensemble"
FIRE_LABEL = "Fire spread model with {label} weather"
FIRE_OTHER_LABEL = "Fire spread model with a single weather forecast (no ensemble)"
NWM_LABEL = "NOAA National Water Model (river flow)"
NWS_LABEL = "NWS river forecasts"
NWS_ISSUER = "National Weather Service (River Forecast Centers)"


def backtest_block(acc: dict) -> dict:
    """``ScorecardBacktest`` from the regional accuracy payload (``api.records.accuracy_payload``)."""
    method = acc.get("method") or {}
    model = acc.get("model") or {}
    rows = [{"region_id": r["id"], "region_name": r.get("name") or r["id"], "status": r["status"],
             "in_sample": r.get("in_sample"), "n_fires": int(r.get("n_fires") or 0), "n_leads": r.get("n_leads"),
             "growth_sorensen": r.get("growth_sorensen"), "growth_ratio_median": r.get("growth_ratio_median")}
            for r in acc.get("regions") or []]
    return {"model": str(model.get("engine") or "pyretechnics"), "metric": str(method.get("metric") or ""),
            "leads_h": [int(x) for x in method.get("leads_h") or []], "weather": str(method.get("weather") or ""),
            "min_fires": int(method.get("min_fires") or MIN_EVENTS), "min_leads": int(method.get("min_leads") or 16),
            "generated_ms": int(acc.get("generated_ms") or 0), "regions": rows}


def state_of(forecasts: int, scored: int, events: int, ended: int) -> str:
    if forecasts == 0:
        return "not_yet_tested"
    if scored >= MIN_FORECASTS and events >= MIN_EVENTS:
        return "scored"
    return "truth_not_in" if ended == 0 else "too_few"


def count_row(rows: Iterable[dict], now: int, *, hazard: str, product: str, kind: str, model_id: str | None,
              label: str, issuer: str, model_status: str | None, event_of=None) -> dict:
    """One ``ScorecardCount``. ``event_of(row)`` names a row's event (default: its fire or flood)."""
    rows = list(rows)
    event_of = event_of or (lambda r: r["where_id"])
    issued = [int(r["issued_ms"]) for r in rows]
    ended = sum(1 for r in rows if r.get("end_ms") is not None and int(r["end_ms"]) <= now)
    events = len({event_of(r) for r in rows})
    scored = 0                                           # no truth is matched in this pass
    return {"hazard": hazard, "product": product, "kind": kind, "model_id": model_id, "label": label,
            "issuer": issuer, "model_status": model_status, "forecasts": len(rows), "events": events,
            "scored": scored, "first_ms": min(issued) if issued else None, "last_ms": max(issued) if issued else None,
            "state": state_of(len(rows), scored, events, ended)}


def _ensemble_of(models: list[str]) -> str | None:
    return next((m for m in models if registry.is_ensemble(m)), None)


def _gauge_of(r: dict) -> str:
    parts = str(r["id"]).split("/")                      # flood/<flood>/<NWSLI>/<issued_ms>
    return parts[2] if len(parts) >= 4 else str(r["id"])


def live_rows(rows: list[dict], now: int, fire_issuer: str) -> list[dict]:
    """Model output recorded live."""
    fire = [r for r in rows if r["product"] == FIRE_PRODUCT]
    out = []
    for mid in registry.ensemble_ids():                  # selectable ensembles, registry order
        m = registry.get(mid)
        out.append(count_row((r for r in fire if _ensemble_of(r["models"]) == mid), now, hazard="fire",
                             product=FIRE_PRODUCT, kind="model", model_id=mid,
                             label=FIRE_LABEL.format(label=m.label), issuer=fire_issuer, model_status=m.status))
    other = [r for r in fire if _ensemble_of(r["models"]) is None]
    if other:
        statuses = [r["model_status"] for r in other if r.get("model_status") in registry.STATUS_RANK]
        out.append(count_row(other, now, hazard="fire", product=FIRE_PRODUCT, kind="model", model_id=None,
                             label=FIRE_OTHER_LABEL, issuer=fire_issuer,
                             model_status=min(statuses, key=registry.status_rank) if statuses else None))
    weather = [r for r in rows if r["product"] == "weather_at_fire"]
    for m in registry.models():
        mine = [r for r in weather if m.id in r["models"]]
        if mine:
            out.append(count_row(mine, now, hazard="weather", product="weather_at_fire", kind="model", model_id=m.id,
                                 label=m.label, issuer=m.issuer, model_status=m.status))
    out.append(count_row((r for r in rows if r["product"] == "nwm_series"), now, hazard="flood",
                         product="nwm_series", kind="model", model_id=None, label=NWM_LABEL,
                         issuer=hooks.NWM_ISSUER, model_status=None))
    return out


def official_rows(rows: list[dict], now: int) -> list[dict]:
    """The NWS river forecasts recorded live; events are gauges."""
    return [count_row((r for r in rows if r["product"] == "gauge_forecast"), now, hazard="flood",
                      product="gauge_forecast", kind="official", model_id=None, label=NWS_LABEL, issuer=NWS_ISSUER,
                      model_status=None, event_of=_gauge_of)]


def scorecard_answer(now: int | None = None, acc: dict | None = None) -> dict:
    """The ``Scorecard`` dict."""
    from ..api.records import accuracy_payload

    now = now_ms() if now is None else int(now)
    acc = accuracy_payload() if acc is None else acc
    backtest = backtest_block(acc)
    rows = [r for r in store.index_rows() if r["status"] != "removed"]
    live = [r for r in rows if r["mode"] == "live"]
    fire_issuer = hooks.FIRE_ISSUER.format(version=backtest["model"].removeprefix("pyretechnics").strip() or "unknown")
    return {
        "generated_ms": now, "metrics_version": store.METRICS_VERSION, "enabled": store.enabled(),
        "min_events": MIN_EVENTS, "min_forecasts": MIN_FORECASTS, "backtest": backtest,
        "live": live_rows([r for r in live if r["kind"] == "model"], now, fire_issuer),
        "official": official_rows([r for r in live if r["kind"] == "official"], now),
        "historical_runs": sum(1 for r in rows if r["mode"] == "historical" and r["product"] == FIRE_PRODUCT),
        "models": cards.model_cards(now, backtest["generated_ms"] or None),
        "ledger": store.totals(now),
    }
