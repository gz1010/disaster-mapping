"""The forecast ledger (brief 7, PLAN-7 3.5 and 4.6, CONTRACT 18): every forecast the app shows, saved exactly as
shown so it can be checked later.

* :mod:`.store`: the folder ``data/ledger/`` (``config.LEDGER_DIR``, read at call time): ``index.sqlite`` (WAL, 5 s busy
  timeout) plus one ``record.json`` and compact payloads per record; list, read, reindex, thin, remove by provider.
* :mod:`.compact`: payload codecs (8-bit counts, 16-bit tenths of an hour, float16), deterministic ``.npz`` bytes.
* :mod:`.hooks`: the guarded entry points the forecast makers call (a ledger failure is logged, never raised).
* :mod:`.promotions`: ``promotions.jsonl``, one line each time an allowed model's registry status first appears or
  changes (shadow first).
* :mod:`.cards`: the fixed model-card text (the fire model, and one card per allowed weather model).
* :mod:`.scorecard`: ``GET /api/scorecard``: the 15-fire back-tests plus the ledger's counts.

The ledger holds forecasts and public data only: never a user location, search, address or browser detail
(``benchmark-validation.md`` 6.3). Nothing here scores a forecast yet (automatic scoring is a later slice).
"""
