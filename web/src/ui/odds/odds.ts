// Odds you can count (brief 7, PLAN-7 §5.5, §5.6, §6.3 and D12; ui-ideas A1). Pure helpers for the dots: a model chance
// shown as "9 of 31 runs" with one dot per run, never as a rounded percentage. Exact or absent (D12): dots only for an
// exact member count, from `burn_probability × members` at the end of the run (when that product is a whole number) and
// from the run's count layers `burned_count_24h` / `burned_count_48h` (backend spread/ensemble.py burned_counts) at
// +24 / +48 h. No "about" dots: a count that is not exact draws nothing.
import { fillCopy } from '../shell/floodCopy'
import { ODDS } from './oddsCopy'

/** A product within this of a whole number is that number (float32 fractions of 31 or 51 runs). */
export const EXACT_EPS = 1e-3
/** The lead times of the count layers (backend COUNT_LEADS_H). */
export const COUNT_LEADS_H = [24, 48] as const
export type CountLead = (typeof COUNT_LEADS_H)[number]

/** Most dots in one row: 51 runs fit one row in Command's 420 px readout; phones (and the hover's small dots) wrap
 *  anything above 31 into rows of equal length (51 → two rows of 26). */
export const MAX_PER_ROW = { wide: 52, narrow: 31 } as const

/** The exact number of runs, or null when `fraction × members` is not a whole number (or out of range). */
export function exactCount(fraction: number, members: number): number | null {
  if (!Number.isFinite(fraction) || !Number.isInteger(members) || members <= 0) return null
  const n = fraction * members
  const k = Math.round(n)
  if (Math.abs(n - k) >= EXACT_EPS || k < 0 || k > members) return null
  return k
}

/** Forensic's hover figures at one spot (review R2): the runs that burned the pixel under the cursor (exact, else null)
 *  and P(BURN). While the count is exact, P(BURN) is that same pixel's k / n, so the box never says "73%" beside "0 of
 *  31 runs"; without an exact count it stays the smooth (bilinear) value between pixels. `nearest` and `smooth` are the
 *  burn probability sampled at the pixel and between pixels. */
export function hoverBurn(nearest: number, smooth: number, members: number): { pBurn: number; burnedRuns: number | null } {
  const burnedRuns = exactCount(nearest, members)
  if (burnedRuns != null) return { pBurn: burnedRuns / members, burnedRuns }
  return { pBurn: Number.isFinite(smooth) ? Math.min(1, Math.max(0, smooth)) : 0, burnedRuns: null }
}

/** A value read from a count layer as a count: a whole number from 0 to `members`, else null (not exact). */
export function countValue(v: number | null | undefined, members: number): number | null {
  if (v == null || !Number.isFinite(v) || !Number.isInteger(v) || v < 0 || v > members) return null
  return v
}

/** Columns of the dot grid: every dot in one row up to `maxPerRow`, else rows of equal length (51 → 26 + 25). */
export function columnsFor(n: number, maxPerRow: number): number {
  if (n <= 0) return 1
  if (n <= maxPerRow) return n
  return Math.ceil(n / Math.ceil(n / maxPerRow))
}

/** Rows of the dot grid. */
export function rowsFor(n: number, maxPerRow: number): number {
  return Math.ceil(Math.max(1, n) / columnsFor(n, maxPerRow))
}

/** Filled first: dot i (0-based) is filled when i < k. */
export function dotStates(k: number, n: number): boolean[] {
  return Array.from({ length: Math.max(0, n) }, (_, i) => i < k)
}

/** The visible line and the accessible name: "{k} of {n} model runs reached this spot by {time}", or at zero the full
 *  zero sentence (not an all-clear). */
export function oddsLine(k: number, n: number, by: string): string {
  return k === 0 ? fillCopy(ODDS.zero, { n, time: by }) : fillCopy(ODDS.line, { k, n, time: by })
}

/** Forensic's hover line: "{k} of {n} runs by {time}" (zero: "… Not an all-clear."). */
export function hoverLine(k: number, n: number, by: string): string {
  return k === 0 ? fillCopy(ODDS.hoverZero, { n, time: by }) : fillCopy(ODDS.hover, { k, n, time: by })
}

/** One stop under the dots: a time after the run's start and the runs that had reached the spot by then. */
export interface OddsStop {
  id: 'h24' | 'h48' | 'end'
  /** "+24 h", "+48 h", "End (72 h)". */
  label: string
  tip: string
  /** Runs that had reached the spot by `byMs` (exact). */
  k: number
  byMs: number
  /** `byMs` in words, with the zone ("Oct 21, 15:50 PDT"). */
  by: string
}

/** The dots of a point: the run's size and its stops, the end of the run last. */
export interface OddsModel {
  n: number
  stops: OddsStop[]
}

/** A count layer at the point: its lead, and the exact count there (null: no value, not loaded, or not exact). */
export interface LeadCount {
  leadH: number
  count: number | null
}

export interface OddsInput {
  /** Runs that reached the spot by the end of the run (exact), else null. */
  k: number | null
  n: number
  startMs: number
  horizonH: number
  /** The run's count layers at the point (only the layers the run has). */
  leads: readonly LeadCount[]
  /** The run has count layers at all (made with brief 7 or later). */
  countLayers: boolean
  /** Formats a time with its zone. */
  fmt: (ms: number) => string
}

const HOUR_MS = 3_600_000

/** The dots of a point (Command's readout, D12), or null when the end count is not exact. The +24 / +48 h stops come
 *  only from the run's count layers, each only when its value is exact, before the end of the run and not above the
 *  end count; a run without count layers keeps the end stop alone, whose tip says why. */
export function oddsModel(i: OddsInput): OddsModel | null {
  if (i.k == null || i.n <= 0) return null
  const endMs = i.startMs + i.horizonH * HOUR_MS
  const stops: OddsStop[] = []
  let floor = 0
  for (const lead of COUNT_LEADS_H) {
    const c = i.leads.find((l) => l.leadH === lead)
    if (!c || c.count == null || lead >= i.horizonH || c.count > i.k || c.count < floor) continue
    floor = c.count
    const byMs = i.startMs + lead * HOUR_MS
    stops.push({ id: lead === 24 ? 'h24' : 'h48', label: fillCopy(ODDS.stop, { h: lead }), tip: fillCopy(ODDS.stopTip, { h: lead }), k: c.count, byMs, by: i.fmt(byMs) })
  }
  const older = !i.countLayers && i.horizonH > COUNT_LEADS_H[0]
  stops.push({
    id: 'end',
    label: fillCopy(ODDS.stopEnd, { h: i.horizonH }),
    tip: older ? ODDS.stopEndOlder : fillCopy(ODDS.stopEndTip, { h: i.horizonH }),
    k: i.k,
    byMs: endMs,
    by: i.fmt(endMs),
  })
  return { n: i.n, stops }
}
