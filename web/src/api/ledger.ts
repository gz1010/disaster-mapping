// The forecast-ledger routes of the Disaster Mapping API (brief 7, PLAN-7 3.5 and 4.4, CONTRACT §18.2; SPEC §6),
// written by backend-ledger (F8a) for web-scorecard and web-data-health. Typed helpers next to api/client.ts: they
// reuse its fetchJson, ApiError and base URL, as api/floods.ts does. Every answer is sent with `no-cache`.
// Example answers for tests: api/__fixtures__/ledger/ (checked against the contract by
// backend/tests/test_ledger_fixtures.py; made by `uv run python -m fire3d.ledger.examples`).
import { API_BASE, fetchJson, type FetchOptions } from './client'
import type { LedgerHazard, LedgerKind, LedgerListResponse, LedgerMode, LedgerProduct, LedgerRecord, Scorecard } from './types'

const api = (path: string) => `${API_BASE}/api${path}`

/** The largest page `GET /api/ledger` gives (`limit` 1-200, default 50). */
export const LEDGER_LIMIT_MAX = 200

/** The filters of `GET /api/ledger`: each optional and an exact match; `cursor` is the last page's `next_cursor`. */
export interface LedgerQuery {
  hazard?: LedgerHazard
  where?: string // incident or flood id
  product?: LedgerProduct
  model?: string // registry id, e.g. "ecmwf_aifs025"
  kind?: LedgerKind
  mode?: LedgerMode // "live" or "historical" (back-tests made afterwards)
  limit?: number
  cursor?: string | null
}

const FILTERS = ['hazard', 'where', 'product', 'model', 'kind', 'mode'] as const

/** `/ledger?…` with the filters given, in a fixed order; `limit` is kept within 1-200. */
export function ledgerQuery(q: LedgerQuery = {}): string {
  const p = new URLSearchParams()
  for (const key of FILTERS) {
    const v = q[key]
    if (v) p.set(key, v)
  }
  if (q.limit != null && Number.isFinite(q.limit)) p.set('limit', String(Math.max(1, Math.min(LEDGER_LIMIT_MAX, Math.round(q.limit)))))
  if (q.cursor) p.set('cursor', q.cursor)
  const s = p.toString()
  return s ? `/ledger?${s}` : '/ledger'
}

/** A fire run's record id: `fire/<incident>/<run_id>`. */
export const fireRecordId = (incidentId: string, runId: string) => `fire/${incidentId}/${runId}`

/** `/ledger/<id>`: ids keep their slashes (the route takes a path), each part is encoded. */
export function ledgerRecordPath(id: string): string {
  return `/ledger/${id.split('/').map(encodeURIComponent).join('/')}`
}

/** `GET /api/scorecard`: back-tests, live counts (mode "live" only), official counts apart, model cards, ledger size. */
export const getScorecard = (opts?: FetchOptions) => fetchJson<Scorecard>(api('/scorecard'), opts)

/** `GET /api/ledger`: newest issue time first; removed records are hidden. 422 on a bad filter or cursor. */
export const getLedger = (q?: LedgerQuery, opts?: FetchOptions) => fetchJson<LedgerListResponse>(api(ledgerQuery(q)), opts)

/** `GET /api/ledger/{id}`: one record; 404 (ApiError) for an unknown or removed id. */
export const getLedgerRecord = (id: string, opts?: FetchOptions) => fetchJson<LedgerRecord>(api(ledgerRecordPath(id)), opts)
