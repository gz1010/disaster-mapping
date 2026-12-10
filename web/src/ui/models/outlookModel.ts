// The model fire-weather outlook as data (brief 7, PLAN-7 §6.2, §7.7 M3, D6, D14, F7): per local day and model, how
// many runs have at least one dry and windy hour (humidity at or below 15 % with wind at or above 15 mph), with the
// highest middle-run fire weather severity (FFWI, 0-100). The AI model's row is shown only when the switch is on (D14).
// Pure (outlookModel.test.ts, from api/__fixtures__/models/fire-weather-outlook-fixture-live.json).
import type { FireWeatherOutlookResponse, OutlookDay, OutlookModel } from '../../api/types'
import { fmtDayDate } from '../../lib/time'
import { ffwiLine, OUTLOOK_NO_DATA, outlookCell, outlookZero } from './modelCopy'

/** The rows shown: the physics-based models always, the AI model only with the switch on. */
export function outlookModels(d: Pick<FireWeatherOutlookResponse, 'models'>, aiOn: boolean): OutlookModel[] {
  return d.models.filter((m) => m.family !== 'ai' || aiOn)
}

/** True when the answer has an AI model row (the switch is offered only then). */
export const hasAiRow = (d: Pick<FireWeatherOutlookResponse, 'models'>): boolean => d.models.some((m) => m.family === 'ai')

export interface OutlookCell {
  modelId: string
  /** Runs with at least one dry and windy hour (null: no data that day). */
  k: number | null
  n: number
  /** k / n (0 with no data). */
  frac: number
  /** "11 of 31 runs", "0 of 31 runs" or "No data for this day." */
  text: string
  /** The full sentence (zero: "0 of 31 runs. Not an all-clear: …"; FFWI added when known). */
  long: string
  zero: boolean
  noData: boolean
  /** "Highest fire weather severity (middle run): 40 of 100", or null. */
  ffwi: string | null
}

/** One day's cell of one model. */
export function outlookCellOf(day: Pick<OutlookDay, 'models'>, m: Pick<OutlookModel, 'id' | 'members'>): OutlookCell {
  const md = day.models.find((x) => x.model_id === m.id)
  const n = md?.members ?? m.members
  const k = md?.members_dry_windy ?? null
  const ffwi = md?.ffwi_p50_max != null && Number.isFinite(md.ffwi_p50_max) ? ffwiLine(String(Math.round(md.ffwi_p50_max))) : null
  if (k == null) return { modelId: m.id, k: null, n, frac: 0, text: OUTLOOK_NO_DATA, long: OUTLOOK_NO_DATA, zero: false, noData: true, ffwi: null }
  const zero = k === 0
  const text = outlookCell(k, n)
  const first = zero ? outlookZero(n) : `${text}.`
  return { modelId: m.id, k, n, frac: n > 0 ? Math.min(1, k / n) : 0, text, long: ffwi ? `${first} ${ffwi}.` : first, zero, noData: false, ffwi }
}

export interface OutlookDayRow {
  date: string
  /** "Thu Dec 10" in the fire's zone. */
  label: string
  cells: OutlookCell[]
}

/** The shown days (10 local days starting today) with a cell per shown model. */
export function outlookRows(d: Pick<FireWeatherOutlookResponse, 'days' | 'time_zone'>, models: readonly OutlookModel[]): OutlookDayRow[] {
  return d.days.map((day) => ({
    date: day.date,
    label: fmtDayDate(day.start_ms, d.time_zone, { weekday: true }),
    cells: models.map((m) => outlookCellOf(day, m)),
  }))
}

/** True when a shown cell is zero (the "not an all-clear" note goes under the strip). */
export const anyZero = (rows: readonly OutlookDayRow[]): boolean => rows.some((r) => r.cells.some((c) => c.zero))
