// "Do the weather models agree?" as data (brief 7, PLAN-7 §6.2, D5, F7): the model groups, the chart series in the
// view's units, the day sentences, the thresholds line with the compared hours in the fire's zone, the table rows and
// the credits. Pure (compareModel.test.ts, from the example answers in api/__fixtures__/models/).
// Model values are raw: each model's own values at the fire point, before the fire forecast shifts its runs onto the
// 3 km model. Physics-based models (GFS 31 + ECMWF 51) and the AI model (AIFS 51) are compared per local day at the
// hours every model computes (00, 06, 12, 18 UTC); HRRR / RRFS are thin lines for their reach and not compared.
import type { CompareBand, CompareDay, CompareFamilyDay, CompareModel, CompareVariable, ModelCompareResponse, WeatherModelFamily, WeatherModelInfo } from '../../api/types'
import { MPH_PER_MS } from '../../lib/format'
import { temperature, windSpeed } from '../../lib/plainLanguage'
import { fmtDayDate, wallParts, zoneAbbr, type TimeFmt } from '../../lib/time'
import type { Units } from '../../state/workspace'
import { OPEN_METEO_CREDIT, type DataCredit } from '../../lib/dataCredits'
import { dayClose, dayDisagree, dayIncomplete, joinAnd, modelUnavailable, type CompareChartVariable } from './modelCopy'

// ------------------------------------------------------------------------------------------------- groups

export interface ModelGroups {
  /** Ensembles of the physics family (bands, solid). */
  physics: CompareModel[]
  /** Ensembles of the AI family (bands, hatched, dashed middle line). */
  ai: CompareModel[]
  /** The 3 km anchors (HRRR, RRFS): thin neutral lines for their reach, not compared. */
  thin: CompareModel[]
  /** Models with no data just now (one line each). */
  unavailable: CompareModel[]
}

/** The answer's models by how they are drawn. A model with state `unavailable` is listed only there. */
export function modelGroups(models: readonly CompareModel[]): ModelGroups {
  const ok = models.filter((m) => m.state === 'ok')
  const ens = (f: WeatherModelFamily) => ok.filter((m) => m.role === 'ensemble' && m.family === f)
  return { physics: ens('physics'), ai: ens('ai'), thin: ok.filter((m) => m.role !== 'ensemble'), unavailable: models.filter((m) => m.state !== 'ok') }
}

/** The line of a model with no data: the backend's sentence verbatim (quota, budget, out of reach), else the plan's. */
export function unavailableLine(m: Pick<CompareModel, 'label' | 'reason'>): string {
  return m.reason?.trim() || modelUnavailable(m.label)
}

// ------------------------------------------------------------------------------------------------- units

export interface VariableUnit {
  unit: string
  /** From the answer's unit (m/s, %, °C, mm) to the view's. */
  convert: (v: number) => number
  /** Decimals of a shown value. */
  digits: number
}

/** The unit of a chart variable in the view's units: wind mph or km/h, humidity %, temperature °F or °C, rain in or mm
 *  per hour. */
export function variableUnit(v: CompareChartVariable, units: Units): VariableUnit {
  const us = units === 'us'
  switch (v) {
    case 'wind':
      return us ? { unit: 'mph', convert: (x) => x * MPH_PER_MS, digits: 0 } : { unit: 'km/h', convert: (x) => x * 3.6, digits: 0 }
    case 'rh':
      return { unit: '%', convert: (x) => x, digits: 0 }
    case 'temp':
      return us ? { unit: '°F', convert: (x) => x * 1.8 + 32, digits: 0 } : { unit: '°C', convert: (x) => x, digits: 0 }
    case 'rain':
      return us ? { unit: 'in/h', convert: (x) => x / 25.4, digits: 2 } : { unit: 'mm/h', convert: (x) => x, digits: 1 }
  }
}

/** The band of a variable (null outside the model's data). */
export function bandOf(m: CompareModel, v: CompareChartVariable): CompareBand | null {
  return v === 'wind' ? m.wind_ms : v === 'rh' ? m.rh_pct : v === 'temp' ? m.temp_c : m.precip_mm
}

export interface ChartSeries {
  id: string
  label: string
  family: WeatherModelFamily
  /** 'band' for an ensemble, 'thin' for a 3 km anchor (its single run: p50). */
  kind: 'band' | 'thin'
  p10: (number | null)[]
  p50: (number | null)[]
  p90: (number | null)[]
}

const conv = (a: readonly (number | null)[], f: (x: number) => number) => a.map((x) => (x == null || !Number.isFinite(x) ? null : f(x)))

/** Every drawn series of one variable in the view's units: physics bands, then the AI band, then the thin lines. */
export function chartSeries(models: readonly CompareModel[], v: CompareChartVariable, units: Units): ChartSeries[] {
  const g = modelGroups(models)
  const u = variableUnit(v, units)
  const out: ChartSeries[] = []
  for (const [kind, list] of [['band', [...g.physics, ...g.ai]], ['thin', g.thin]] as const) {
    for (const m of list) {
      const b = bandOf(m, v)
      if (!b) continue
      out.push({ id: m.id, label: m.label, family: m.family, kind, p10: conv(b.p10, u.convert), p50: conv(b.p50, u.convert), p90: conv(b.p90, u.convert) })
    }
  }
  return out
}

/** The look of a series: the first physics ensemble amber, the next ones grey, the AI ensemble hatched, anchors thin. */
export type SeriesLook = 'p0' | 'p1' | 'ai' | 'thin'
export function seriesLooks(series: readonly ChartSeries[]): SeriesLook[] {
  let physics = 0
  return series.map((s) => (s.kind === 'thin' ? 'thin' : s.family === 'ai' ? 'ai' : physics++ === 0 ? 'p0' : 'p1'))
}

/** The y range of the series over their values (rain and humidity start at 0; humidity at most 100). */
export function yDomain(series: readonly ChartSeries[], v: CompareChartVariable): [number, number] {
  let lo = Infinity
  let hi = -Infinity
  for (const s of series)
    for (const a of [s.p10, s.p50, s.p90])
      for (const x of a) {
        if (x == null) continue
        if (x < lo) lo = x
        if (x > hi) hi = x
      }
  if (!Number.isFinite(lo)) return v === 'rh' ? [0, 100] : [0, 1]
  if (v === 'rain' || v === 'wind') lo = 0
  if (v === 'rh') {
    lo = Math.max(0, Math.floor(lo / 10) * 10)
    hi = Math.min(100, Math.ceil(hi / 10) * 10)
  }
  if (hi - lo < 1e-9) hi = lo + 1
  return [lo, hi]
}

// ------------------------------------------------------------------------------------------------- days

/** "Thursday, Dec 11" in the fire's zone (the day's local start). */
export function dayLabel(day: Pick<CompareDay, 'start_ms'>, tz: string): string {
  const p = wallParts(day.start_ms, tz)
  return `${WEEKDAY_LONG[p.weekday]}, ${fmtDayDate(day.start_ms, tz)}`
}
const WEEKDAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

const familyDay = (d: CompareDay, f: WeatherModelFamily): CompareFamilyDay | null => d.families.find((x) => x.family === f) ?? null

/** A family's value of one variable on a day, in words and the view's units: the highest middle wind, the lowest middle
 *  humidity, the highest middle temperature. */
export function familyValueText(fd: CompareFamilyDay | null, v: CompareVariable, units: Units): string {
  if (!fd) return '—'
  if (v === 'wind') return windSpeed(fd.wind_p50_max_ms, units).text
  if (v === 'rh') return fd.rh_p50_min_pct == null ? '—' : `${Math.round(fd.rh_p50_min_pct)}%`
  return temperature(fd.temp_p50_max_c, units).text
}

export type DayKind = 'disagree' | 'close' | 'incomplete'

/** How a day reads: "disagree" when the backend found a difference at or over a threshold, "close" only when both
 *  families cover every compared hour of the day, else "incomplete" (never called close on partial data). */
export function dayKind(d: Pick<CompareDay, 'disagree' | 'complete'>): DayKind {
  if (d.disagree.length > 0) return 'disagree'
  return d.complete ? 'close' : 'incomplete'
}

/** The day's sentence (PLAN-7 §6.2). */
export function daySentence(d: CompareDay, tz: string, units: Units): string {
  const label = dayLabel(d, tz)
  const kind = dayKind(d)
  if (kind === 'close') return dayClose(label)
  if (kind === 'incomplete') return dayIncomplete(label)
  const first = d.disagree[0]
  return dayDisagree(label, d.disagree, first, familyValueText(familyDay(d, 'ai'), first, units), familyValueText(familyDay(d, 'physics'), first, units))
}

// ------------------------------------------------------------------------------------------------- thresholds line

/** The compared hours (UTC) as local times in the fire's zone, earliest local time first: "4 AM, 10 AM, 4 PM and 10 PM
 *  PST" (12-hour) or "04:00, 10:00, 16:00 and 22:00 PST". `refMs` picks the day (and so standard or daylight time). */
export function sampleTimesText(hoursUtc: readonly number[], tz: string, clock: TimeFmt['clock'], refMs: number): string {
  const day0 = Math.floor(refMs / 86_400_000) * 86_400_000
  const times = hoursUtc.map((h) => day0 + h * 3_600_000)
  const local = times.map((ms) => ({ ms, p: wallParts(ms, tz) })).sort((a, b) => a.p.hour * 60 + a.p.minute - (b.p.hour * 60 + b.p.minute))
  const label = ({ p }: { p: { hour: number; minute: number } }) => {
    const mm = p.minute ? `:${String(p.minute).padStart(2, '0')}` : ''
    if (clock === '24h') return `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`
    return `${p.hour % 12 === 0 ? 12 : p.hour % 12}${mm} ${p.hour < 12 ? 'AM' : 'PM'}`
  }
  return `${joinAnd(local.map(label))} ${zoneAbbr(times[0] ?? refMs, tz)}`
}

// ------------------------------------------------------------------------------------------------- table

export interface TableRow {
  tMs: number
  /** Per drawn series, "21 (15–28)" or "—". */
  cells: string[]
}

/** The table alternative: one row every 6 hours at the compared hours, one column per drawn series (middle run with the
 *  10th-90th percentile range in brackets; a thin line's single value). */
export function tableRows(t: readonly number[], series: readonly ChartSeries[], hoursUtc: readonly number[], digits: number): TableRow[] {
  const f = (x: number | null) => (x == null ? null : x.toFixed(digits))
  const out: TableRow[] = []
  t.forEach((ms, i) => {
    if (!hoursUtc.includes(new Date(ms).getUTCHours())) return
    const cells = series.map((s) => {
      const mid = f(s.p50[i])
      if (mid == null) return '—'
      if (s.kind === 'thin') return mid
      const lo = f(s.p10[i])
      const hi = f(s.p90[i])
      return lo != null && hi != null && lo !== hi ? `${mid} (${lo}–${hi})` : mid
    })
    if (cells.some((c) => c !== '—')) out.push({ tMs: ms, cells })
  })
  return out
}

// ------------------------------------------------------------------------------------------------- credits

/** The credits under the panel: each shown model's credit with its link (one line per distinct credit, in the
 *  answer's order; ECMWF's covers both ECMWF models), then "Weather data by Open-Meteo.com". */
export function compareCredits(shown: readonly Pick<CompareModel, 'id'>[], registry: readonly Pick<WeatherModelInfo, 'id' | 'credit' | 'credit_url'>[]): DataCredit[] {
  const out: DataCredit[] = []
  for (const m of shown) {
    const r = registry.find((x) => x.id === m.id)
    if (!r?.credit || out.some((c) => c.text === r.credit)) continue
    out.push({ id: `credit-${m.id}`, text: r.credit, href: r.credit_url })
  }
  return [...out, OPEN_METEO_CREDIT]
}

/** True when the answer has model values to draw. */
export function hasValues(r: Pick<ModelCompareResponse, 'state' | 'models' | 't_ms'> | null): boolean {
  return r != null && r.state === 'ok' && r.t_ms.length > 0 && r.models.some((m) => m.state === 'ok')
}
