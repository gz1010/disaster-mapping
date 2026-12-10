// The data-health model (brief 7, PLAN-7 §6.6, §7.8 M1): every row kind and every state word, from literal LiveStatus
// objects, the flood example answers (api/__fixtures__/floods/) and the optional-source samples
// (extras/__fixtures__/samples.ts); Public hides the Model rows; the cells ("—", ages, the unreachable line, amber only
// for Stale and Could not be reached); and the wording guard over every string of healthCopy.ts.
import { describe, expect, it } from 'vitest'
import floodDetail from '../../api/__fixtures__/floods/detail.json'
import floodStatus from '../../api/__fixtures__/floods/status.json'
import type { FloodDetailResponse, FloodLiveStatus, LiveStatus } from '../../api/types'
import { CAMERAS_SAMPLE, IMAGERY_SAMPLE } from '../../extras/__fixtures__/samples'
import { timeFmt } from '../../lib/time'
import * as COPY from './healthCopy'
import {
  extrasHealth,
  extrasRows,
  evacuationHealth,
  fireRows,
  fireWeatherHealth,
  FLOOD_KIND,
  FLOOD_ORDER,
  floodLayerHealth,
  floodRows,
  groupRows,
  healthCells,
  healthRows,
  loopRows,
  recordHealth,
  type FireHealthInput,
  type HealthInput,
  type HealthRow,
} from './healthModel'

const H = 3_600_000
const NOW = Date.UTC(2026, 11, 10, 18, 0) // Dec 10, 2026 18:00 UTC
const TF = timeFmt('America/Los_Angeles', '24h')

const LIVE: LiveStatus = {
  last_refresh_ms: NOW - 6 * 60_000,
  next_refresh_ms: NOW + 9 * 60_000,
  active_incidents: 7,
  detections_24h_ca: 120,
  auto_build: true,
  detections_24h: 412,
}
const FLOOD_STATUS = floodStatus as FloodLiveStatus
const FLOOD = (floodDetail as unknown as FloodDetailResponse).manifest!

const ok = <T,>(data: T) => ({ data, error: false })
const none = { data: null, error: false }

function input(p: Partial<HealthInput> = {}): HealthInput {
  return { view: 'command', live: ok(LIVE), flood: ok(FLOOD_STATUS), nowMs: NOW, tf: TF, ...p }
}

// ------------------------------------------------------------------------------------------------ a live fire
const FIRE_SOURCES = [
  { name: 'NASA FIRMS', detail: 'VIIRS NOAA-20, NOAA-21', fetched_ms: NOW - 20 * 60_000 },
  { name: 'NIFC WFIGS perimeters', detail: '2 perimeters', fetched_ms: NOW - 20 * 60_000 },
  { name: 'Open-Meteo weather', detail: 'open-meteo:gfs025', fetched_ms: NOW - 20 * 60_000 },
]

function liveFire(over: Partial<FireHealthInput> = {}): FireHealthInput {
  return {
    summary: { mode: 'live', updated_ms: NOW - 2 * H },
    manifest: {
      mode: 'live',
      built_ms: NOW - 30 * 60_000,
      time_range: { start_ms: NOW - 48 * H, end_ms: NOW, now_ms: NOW - 40 * 60_000, last_detection_ms: NOW - 40 * 60_000 } as never,
      data_sources: FIRE_SOURCES,
    },
    perimeters: { perimeters: [{ t_ms: NOW - 9 * H, source: 'NIFC WFIGS', acres: 1200 }] } as never,
    detections: { detections: [{ t_ms: NOW - 40 * 60_000, instrument: 'VIIRS', satellite: 'N21' }] } as never,
    forecast: {
      run_id: 'live-20261210T1700',
      issued_ms: NOW - H,
      start_ms: NOW - H,
      horizon_h: 72,
      weather: { source: 'open-meteo:gfs025', ensemble: 'gfs025', members: 31 },
    } as never,
    weather: { source: 'open-meteo:gfs025', t_ms: [NOW - 2 * H, NOW + 70 * H], forecast_from_ms: NOW - H } as never,
    official: null,
    ...over,
  }
}

function pastFire(): FireHealthInput {
  const f = liveFire()
  return {
    ...f,
    summary: { mode: 'historical', updated_ms: Date.UTC(2025, 0, 20) },
    manifest: { ...f.manifest!, mode: 'historical', built_ms: NOW - 5 * 24 * H, time_range: { ...f.manifest!.time_range, now_ms: Date.UTC(2025, 0, 9) } },
  }
}

const byId = (rows: readonly HealthRow[], id: string) => {
  const r = rows.find((x) => x.id === id)
  if (!r) throw new Error(`no row ${id}: ${rows.map((x) => x.id).join(', ')}`)
  return r
}

// ------------------------------------------------------------------------------------------------ loops
describe('the two loops (always shown)', () => {
  it('a running fire loop: Updated, last and next check, the counts it knows', () => {
    const [fire, flood] = loopRows(input())
    expect(fire).toMatchObject({ id: 'loop-fire', source: 'Fire lists and satellite detections', kind: 'measured', state: 'updated', checkedMs: LIVE.last_refresh_ms, newestMs: null, nextMs: LIVE.next_refresh_ms })
    expect(fire.detail).toBe('7 fires listed · 412 heat detections in 24 hours')
    expect(fire.link?.href).toMatch(/^https:\/\//)
    // the flood loop, from the example answer
    expect(flood).toMatchObject({ id: 'loop-flood', source: 'River gauges and NWS flood products', kind: 'official', state: 'updated', checkedMs: 1793814900000, nextMs: 1793815800000 })
    expect(flood.detail).toBe('7 floods listed · 4 gauges in flood')
  })

  it('"Could not be reached" when the lists could not be read (a null count is unknown, never 0)', () => {
    const [fire, flood] = loopRows(input({ live: ok({ ...LIVE, active_incidents: null }), flood: ok({ ...FLOOD_STATUS, active_floods: null, gauges_in_flood: null }) }))
    expect(fire.state).toBe('unreachable')
    expect(fire.detail).toBe('412 heat detections in 24 hours')
    expect(flood.state).toBe('unreachable')
    expect(flood.detail).toBeNull()
    // the failed check is the loop's last cycle; nothing more is known about what is still shown
    expect(healthCells(fire, NOW, TF).note).toBe(`Fire lists and satellite detections could not be reached at ${healthCells(fire, NOW, TF).checked.text}.`)
  })

  it('"Not checked yet" before the first cycle; "Could not be reached" when the status itself failed', () => {
    const [fire] = loopRows(input({ live: ok({ ...LIVE, last_refresh_ms: null, next_refresh_ms: null }) }))
    expect(fire.state).toBe('not-checked')
    expect(loopRows(input({ live: none }))[0].state).toBe('not-checked')
    const failed = loopRows(input({ live: { data: null, error: true } }))[0]
    expect(failed.state).toBe('unreachable')
    expect(healthCells(failed, NOW, TF).note).toBe('Fire lists and satellite detections could not be reached.')
  })
})

// ------------------------------------------------------------------------------------------------ the open fire
describe('the open fire (dataStatus rows and officialRows)', () => {
  it('a live fire: kinds, the live loop\'s check times, the forecast\'s issue time, links from the credits', () => {
    const rows = fireRows(liveFire(), input())
    // the agency record's row comes from the summary's update time even before the official answers (officialRows)
    expect(rows.map((r) => r.id)).toEqual(['fire-observations', 'fire-perimeter', 'fire-detection', 'fire-forecast', 'fire-weather', 'fire-record', 'fire-bundle'])
    const obs = byId(rows, 'fire-observations')
    expect(obs).toMatchObject({ kind: 'measured', state: 'updated', checkedMs: LIVE.last_refresh_ms, newestMs: NOW - 40 * 60_000, nextMs: LIVE.next_refresh_ms, live: true })
    expect(obs.link?.label).toBe('NASA FIRMS')
    expect(byId(rows, 'fire-perimeter')).toMatchObject({ kind: 'official', newestMs: NOW - 9 * H })
    expect(byId(rows, 'fire-perimeter').link?.label).toBe('NIFC WFIGS')
    expect(byId(rows, 'fire-detection').kind).toBe('measured')
    expect(byId(rows, 'fire-forecast')).toMatchObject({ kind: 'model', checkedMs: NOW - H, newestMs: NOW - H })
    expect(byId(rows, 'fire-forecast').link?.label).toBe('pyretechnics')
    expect(byId(rows, 'fire-weather')).toMatchObject({ kind: 'model', checkedMs: NOW - H, newestMs: NOW + 70 * H })
    expect(byId(rows, 'fire-weather').link?.label).toBe('Open-Meteo')
    expect(byId(rows, 'fire-bundle')).toMatchObject({ kind: 'estimate', newestMs: NOW - 30 * 60_000, link: null })
  })

  it('a stale observation is "Stale" (amber)', () => {
    const f = liveFire()
    const stale = fireRows({ ...f, manifest: { ...f.manifest!, time_range: { ...f.manifest!.time_range, now_ms: NOW - 20 * H } } }, input())
    const obs = byId(stale, 'fire-observations')
    expect(obs.state).toBe('stale')
    expect(healthCells(obs, NOW, TF)).toMatchObject({ stateWord: 'Stale', warn: true })
  })

  it('a past fire: checked = the bundle build, no next check, no ages', () => {
    const rows = fireRows(pastFire(), input())
    const obs = byId(rows, 'fire-observations')
    expect(obs).toMatchObject({ checkedMs: NOW - 5 * 24 * H, nextMs: null, live: false })
    const c = healthCells(obs, NOW, TF)
    expect(c.checked.sub).toBeNull()
    expect(c.newest.sub).toBeNull()
    expect(c.next).toEqual({ text: '—', sub: null })
    expect(byId(rows, 'fire-forecast').nextMs).toBeNull()
  })

  it('no forecast run is "Not checked yet"; a bundle with no perimeter checked and found none', () => {
    const rows = fireRows(liveFire({ forecast: null, perimeters: { perimeters: [] } as never }), input())
    expect(byId(rows, 'fire-forecast').state).toBe('not-checked')
    expect(byId(rows, 'fire-perimeter')).toMatchObject({ state: 'updated', newestMs: null, detail: 'None in this bundle' })
  })

  it('a synthetic fixture bundle gets no source links (nothing real to credit)', () => {
    const f = liveFire()
    const rows = fireRows(
      liveFire({
        manifest: { ...f.manifest!, data_sources: [{ name: 'Synthetic detections', detail: 'fixture:synthetic', fetched_ms: NOW }] },
        forecast: { ...f.forecast!, weather: { source: 'fixture:synthetic-gfs025', ensemble: 'gfs025', members: 31 } },
        weather: { ...f.weather!, source: 'fixture:synthetic' },
      }),
      input(),
    )
    expect(rows.filter((r) => r.link)).toEqual([])
  })

  it('official rows: issuer times, check times, states and source pages', () => {
    const rows = fireRows(
      liveFire({
        official: {
          evacuation: { state: 'none-listed', checkedMs: NOW - 2 * 60_000, sourceUpdatedMs: NOW - 4 * 60_000, sourceUrl: 'https://gis.data.ca.gov/x', checkedBy: 'Cal OES', zones: [] },
          fireWeather: { state: 'active', checkedMs: NOW - 3 * 60_000, sourceUrl: 'https://api.weather.gov/alerts', alerts: [{ sentMs: NOW - 5 * H }, { onsetMs: NOW - 2 * H }] },
          calfire: { state: 'available', updatedMs: NOW - 3 * H, checkedMs: NOW - 10 * 60_000, url: 'https://www.fire.ca.gov/incidents/x', issuer: 'CAL FIRE', linkLabel: 'CAL FIRE' },
        },
      }),
      input(),
    )
    expect(rows.map((r) => r.id)).toEqual(['fire-observations', 'fire-perimeter', 'fire-detection', 'fire-forecast', 'fire-weather', 'fire-evacuation', 'fire-nws-fire-weather', 'fire-record', 'fire-bundle'])
    const ev = byId(rows, 'fire-evacuation')
    expect(ev).toMatchObject({ kind: 'official', state: 'updated', checkedMs: NOW - 2 * 60_000, newestMs: NOW - 4 * 60_000, nextMs: null })
    expect(ev.link).toEqual({ href: 'https://gis.data.ca.gov/x', label: 'Cal OES' })
    expect(ev.detail).toContain('That is not an all-clear.')
    const fw = byId(rows, 'fire-nws-fire-weather')
    expect(fw).toMatchObject({ source: 'NWS fire weather alerts', state: 'updated', checkedMs: NOW - 3 * 60_000, newestMs: NOW - 2 * H })
    expect(byId(rows, 'fire-record')).toMatchObject({ source: 'CAL FIRE record', state: 'updated', checkedMs: NOW - 10 * 60_000, newestMs: NOW - 3 * H })
    expect(byId(rows, 'fire-record').link?.href).toBe('https://www.fire.ca.gov/incidents/x')
  })

  it('a border fire: each evacuation source keeps its own time in the detail, never one time for both', () => {
    const rows = fireRows(
      liveFire({
        official: {
          evacuation: {
            state: 'listed',
            checkedMs: NOW - 60_000,
            zones: [1, 2],
            sources: [
              { id: 'caloes_evacuations', aggregator: 'Cal OES', credit: 'Cal OES', url: 'https://a.example.gov/', homeState: 'CA', answered: true, checkedMs: NOW, updatedMs: NOW - 5 * 60_000, reason: null },
              { id: 'or_oem_evacuations', aggregator: 'Oregon OEM', credit: 'OEM', url: 'https://b.example.gov/', homeState: 'OR', answered: true, checkedMs: NOW, updatedMs: NOW - 15 * 60_000, reason: null },
            ],
          },
        },
      }),
      input(),
    )
    const ev = byId(rows, 'fire-evacuation')
    expect(ev.newestMs).toBeNull()
    expect(ev.detail).toMatch(/Cal OES .*; Oregon OEM /)
    expect(ev.link?.href).toBe('https://a.example.gov/')
  })

  it('state words of the official sources', () => {
    expect(['listed', 'none-listed', 'unavailable', 'not-available', 'past-date', 'loading', 'not-checked'].map(evacuationHealth)).toEqual([
      'updated',
      'updated',
      'unreachable',
      'not-used',
      'not-used',
      'not-checked',
      'not-checked',
    ])
    expect(fireWeatherHealth('active')).toBe('updated')
    expect(fireWeatherHealth('none')).toBe('updated')
    expect(fireWeatherHealth('unavailable', 'upstream_error')).toBe('unreachable')
    expect(fireWeatherHealth('unavailable', 'request_error')).toBe('unreachable')
    expect(fireWeatherHealth('unavailable', 'demo')).toBe('not-used')
    expect(fireWeatherHealth('unavailable', 'not_checked')).toBe('not-used')
    expect(fireWeatherHealth('past-date', 'past_date')).toBe('not-used')
    expect(fireWeatherHealth('past-date', 'upstream_error')).toBe('unreachable')
    expect(fireWeatherHealth('loading')).toBe('not-checked')
    expect(recordHealth('available')).toBe('updated')
    expect(recordHealth('unavailable', true)).toBe('unreachable')
    expect(recordHealth('unavailable')).toBe('not-used')
    expect(recordHealth('loading')).toBe('not-checked')
  })

  it('an unreachable evacuation source says when it was checked; nothing is said to be shown', () => {
    const rows = fireRows(liveFire({ official: { evacuation: { state: 'unavailable', checkedMs: NOW - 4 * 60_000, zones: [] } } }), input())
    const ev = byId(rows, 'fire-evacuation')
    const c = healthCells(ev, NOW, TF)
    expect(c).toMatchObject({ stateWord: 'Could not be reached', warn: true })
    expect(c.note).toBe(`Evacuation zones could not be reached at ${c.checked.text}.`)
  })
})

// ------------------------------------------------------------------------------------------------ the open flood
describe('the open flood (layer_status)', () => {
  it('every layer of the example answer, in order, with the plan\'s kinds', () => {
    const rows = floodRows({ manifest: FLOOD }, input())
    expect(rows.map((r) => r.id)).toEqual(FLOOD_ORDER.map((id) => `flood-${id}`))
    for (const r of rows) expect(r.kind).toBe(FLOOD_KIND[r.id.slice('flood-'.length) as keyof typeof FLOOD_KIND])
    expect(FLOOD_KIND).toMatchObject({ gauges: 'official', warnings: 'official', floodplain: 'official', water_satellite: 'measured', terrain: 'measured', naip: 'measured', water_model: 'model', water_forecast: 'model' })
    const gauges = byId(rows, 'flood-gauges')
    // a live flood: the flood loop's next check for the two layers it appends to, none for the others
    expect(gauges).toMatchObject({ state: 'updated', checkedMs: FLOOD.built_ms, newestMs: FLOOD.layer_status.gauges.time_ms, nextMs: FLOOD_STATUS.next_refresh_ms, live: true })
    expect(byId(rows, 'flood-warnings').nextMs).toBe(FLOOD_STATUS.next_refresh_ms)
    expect(byId(rows, 'flood-terrain')).toMatchObject({ nextMs: null, newestMs: null })
    expect(healthCells(byId(rows, 'flood-terrain'), NOW, TF).newest.text).toBe('—')
    // the backend's reason, verbatim, when it gives one (the example's satellite layer says why)
    expect(byId(rows, 'flood-water_satellite').detail).toBe(FLOOD.layer_status.water_satellite.reason)
    for (const r of rows) expect(r.link?.href ?? '').toMatch(/^https:\/\//)
  })

  it('the flood loop\'s refresh time counts for gauges and warnings', () => {
    const rows = floodRows({ manifest: { ...FLOOD, refreshed_ms: FLOOD.built_ms + H } }, input())
    expect(byId(rows, 'flood-gauges').checkedMs).toBe(FLOOD.built_ms + H)
    expect(byId(rows, 'flood-floodplain').checkedMs).toBe(FLOOD.built_ms)
  })

  it('states: ok, unavailable, not configured, not covered, not for past dates', () => {
    expect(floodLayerHealth('ok')).toBe('updated')
    expect(floodLayerHealth('unavailable')).toBe('unreachable')
    expect(floodLayerHealth('not_configured')).toBe('not-used')
    expect(floodLayerHealth('not_covered')).toBe('not-used')
    expect(floodLayerHealth('not_available_for_past_dates')).toBe('not-used')
    const m = structuredClone(FLOOD)
    m.layer_status.water_satellite = { status: 'unavailable', reason: 'NASA Earthdata did not answer.', source: 'x', time_ms: null }
    const r = byId(floodRows({ manifest: m }, input()), 'flood-water_satellite')
    expect(r.detail).toBe('NASA Earthdata did not answer.')
    expect(healthCells(r, NOW, TF).note).toMatch(/^Water seen by satellite \(NASA OPERA\) could not be reached at .+\.$/)
  })

  it('a past flood: no next check and no ages', () => {
    const rows = floodRows({ manifest: { ...FLOOD, mode: 'historical' } }, input())
    expect(rows.every((r) => r.nextMs == null && !r.live)).toBe(true)
  })
})

// ------------------------------------------------------------------------------------------------ optional sources
describe('optional layers that are on (cameras, recent imagery)', () => {
  it('one row per source of the answer, with its cadence as the next check', () => {
    const rows = extrasRows({ cameras: { data: CAMERAS_SAMPLE, error: null } }, true)
    expect(rows.length).toBe(CAMERAS_SAMPLE.sources.length)
    const first = rows[0]
    expect(first).toMatchObject({ kind: 'measured', state: 'updated', checkedMs: CAMERAS_SAMPLE.retrieved_ms, nextText: CAMERAS_SAMPLE.sources[0].cadence })
    expect(healthCells(first, NOW, TF).next).toEqual({ text: CAMERAS_SAMPLE.sources[0].cadence, sub: null })
    for (const r of rows) expect(r.link?.href ?? '').toMatch(/^https:\/\//)
    expect(extrasRows({ recentImagery: { data: IMAGERY_SAMPLE, error: null } }, false).length).toBe(IMAGERY_SAMPLE.sources.length)
  })

  it('a failed refresh: Could not be reached, and the data still shown with their time', () => {
    const rows = extrasRows({ cameras: { data: CAMERAS_SAMPLE, error: 'The server did not answer.' } }, true)
    const c = healthCells(rows[0], NOW, TF)
    expect(c.stateWord).toBe('Could not be reached')
    expect(c.note).toMatch(/could not be reached\. Still shown: its data from .+\.$/)
  })

  it('states: no answer yet, not covered, upstream error, past dates', () => {
    expect(extrasHealth({ data: null, error: null })).toBe('not-checked')
    expect(extrasHealth({ data: null, error: 'x' })).toBe('unreachable')
    expect(extrasHealth({ data: { ...CAMERAS_SAMPLE, status: 'unavailable', reason_code: 'state_not_available', sources: [] }, error: null })).toBe('not-used')
    expect(extrasHealth({ data: { ...CAMERAS_SAMPLE, status: 'unavailable', reason_code: 'upstream_error' }, error: null })).toBe('unreachable')
    expect(extrasHealth({ data: { ...CAMERAS_SAMPLE, status: 'not_available_for_past_dates', reason_code: 'past_date' }, error: null })).toBe('not-used')
    // no sources at all: one row named after the layer, with the answer's reason
    const rows = extrasRows({ cameras: { data: { ...CAMERAS_SAMPLE, status: 'unavailable', reason: 'Cameras are listed for California only.', reason_code: 'state_not_available', sources: [] }, error: null } }, true)
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ source: 'Public cameras', state: 'not-used', detail: 'Cameras are listed for California only.' })
  })
})

// ------------------------------------------------------------------------------------------------ views
describe('views: Public hides the Model rows', () => {
  const all = (view: HealthInput['view']) =>
    healthRows(input({ view, fire: liveFire(), floodEvent: { manifest: FLOOD }, extras: { cameras: { data: CAMERAS_SAMPLE, error: null } } }))

  it('Command and Forensic list the Model rows; Public lists every other row', () => {
    for (const view of ['command', 'forensic'] as const) {
      const rows = all(view)
      expect(rows.filter((r) => r.kind === 'model').map((r) => r.id)).toEqual(['fire-forecast', 'fire-weather', 'flood-water_forecast', 'flood-water_model'])
    }
    const pub = all('public')
    expect(pub.some((r) => r.kind === 'model')).toBe(false)
    expect(pub.length).toBe(all('command').length - 4)
    expect(pub.map((r) => r.source).join(' ')).not.toMatch(/forecast flooded area|National Water Model|spread forecast|Weather for the forecast/)
    expect(COPY.PUBLIC_FOOTNOTE).toBe('Model sources are listed in Command and Forensic.')
  })

  it('no event open: only the two loops', () => {
    expect(healthRows(input()).map((r) => r.id)).toEqual(['loop-fire', 'loop-flood'])
  })

  it('groups keep the order loops, fire, flood, optional layers', () => {
    expect(groupRows(all('command')).map((g) => g.group)).toEqual(['loops', 'fire', 'flood', 'extras'])
  })
})

// ------------------------------------------------------------------------------------------------ cells
describe('cells', () => {
  const row: HealthRow = {
    id: 'x',
    group: 'loops',
    source: 'X',
    detail: null,
    kind: 'measured',
    checkedMs: NOW - 12 * 60_000,
    newestMs: NOW - 3 * H,
    nextMs: NOW + 9 * 60_000,
    nextText: null,
    state: 'updated',
    link: null,
    live: true,
  }

  it('times in the view\'s zone and clock, with ages for live rows', () => {
    const c = healthCells(row, NOW, TF)
    expect(c.checked).toEqual({ text: 'Dec 10, 09:48 PST', sub: '12 min ago' })
    expect(c.newest).toEqual({ text: 'Dec 10, 07:00 PST', sub: '3 h old' })
    expect(c.next).toEqual({ text: 'Dec 10, 10:09 PST', sub: 'in 9 min' })
    expect(c).toMatchObject({ kindWord: 'Measured', stateWord: 'Updated', warn: false, note: null })
    expect(healthCells({ ...row, nextMs: NOW - 60_000 }, NOW, TF).next.sub).toBe('due now')
    expect(healthCells({ ...row, checkedMs: null, newestMs: null, nextMs: null }, NOW, TF)).toMatchObject({ checked: { text: '—' }, newest: { text: '—' }, next: { text: '—' } })
  })

  it('the five state words; amber only for Stale and Could not be reached', () => {
    const words = (['updated', 'stale', 'unreachable', 'not-checked', 'not-used'] as const).map((state) => healthCells({ ...row, state }, NOW, TF))
    expect(words.map((w) => w.stateWord)).toEqual(['Updated', 'Stale', 'Could not be reached', 'Not checked yet', 'Not used here'])
    expect(words.map((w) => w.warn)).toEqual([false, true, true, false, false])
  })

  it('the unreachable line: word for word when both times are known, trimmed when one is not', () => {
    expect(COPY.unreachableLine('NWS', '09:48', '07:00')).toBe('NWS could not be reached at 09:48. Still shown: its data from 07:00.')
    expect(COPY.unreachableLine('NWS', '09:48', null)).toBe('NWS could not be reached at 09:48.')
    expect(COPY.unreachableLine('NWS', null, '07:00')).toBe('NWS could not be reached. Still shown: its data from 07:00.')
    expect(COPY.unreachableLine('NWS', null, null)).toBe('NWS could not be reached.')
    const c = healthCells({ ...row, state: 'unreachable', failedAtMs: NOW - 12 * 60_000, shownFromMs: NOW - 3 * H }, NOW, TF)
    expect(c.note).toBe('X could not be reached at Dec 10, 09:48 PST. Still shown: its data from Dec 10, 07:00 PST.')
  })
})

// ------------------------------------------------------------------------------------------------ words
/** Words the panel and the Source tab never use (CLAUDE.md, BRIEF-7): "safe", "low risk", an all-clear (only "is not an
 *  all-clear"), the reference demo's name, and words that rank AI models. */
const BANNED: { name: string; re: RegExp }[] = [
  { name: 'safe', re: /\bsafe(ty|ly)?\b/i },
  { name: 'low risk', re: /\blow[- ]risk\b/i },
  { name: 'all-clear (not negated)', re: /(?<!\bnot an )\ball[- ]clear\b/i },
  { name: 'reference demo name', re: new RegExp(['fire', 'trace'].join('\\s*'), 'i') },
  { name: 'better', re: /\bbetter\b/i },
  { name: 'smarter', re: /\bsmarter\b/i },
  { name: 'advanced', re: /\badvanced\b/i },
  { name: 'more accurate', re: /\bmore accurate\b/i },
  { name: 'green', re: /\bgreen\b/i },
]

export function wordingProblems(text: string): string[] {
  return BANNED.filter((b) => b.re.test(text)).map((b) => b.name)
}

/** Every string healthCopy.ts exports (constants, records, and a sample of each function). */
export function healthCopyStrings(): string[] {
  const out: string[] = []
  const walk = (v: unknown) => {
    if (typeof v === 'string') out.push(v)
    else if (Array.isArray(v)) v.forEach(walk)
    else if (v && typeof v === 'object') Object.values(v).forEach(walk)
  }
  for (const v of Object.values(COPY)) if (typeof v !== 'function') walk(v)
  out.push(
    COPY.unreachableLine('NWS', 'Dec 10, 09:48 PST', 'Dec 10, 07:00 PST'),
    COPY.fireLoopDetail(1, 2) ?? '',
    COPY.floodLoopDetail(1, 1) ?? '',
    COPY.oldText('3 h'),
    COPY.linkName('NWS', 'NWS'),
    COPY.receiptLine({ runId: 'r', issued: 'Dec 10', members: 51, weather: 'ECMWF AIFS 51 (AI)', anchor: 'NOAA HRRR (3 km)' }),
    COPY.receiptLine({ runId: 'r', issued: 'Dec 10', members: 1, weather: 'NOAA GFS', anchor: null }),
    COPY.filesLine(8, 610_267),
  )
  return out
}

describe('words', () => {
  it('the plan\'s strings, word for word', () => {
    expect(COPY.MENU_LABEL).toBe('Data sources and freshness')
    expect(COPY.MENU_SUB).toBe('When each source was last checked, and how old its data is')
    expect(COPY.PANEL_TITLE).toBe('Data sources and freshness')
    expect(COPY.PANEL_SUBTITLE).toBe('Each source, its last check and the age of its newest data. Official, measured, estimate or model, each with its time.')
    expect(Object.values(COPY.COLUMNS)).toEqual(['Source', 'Last checked', 'Newest data', 'Next check', 'State', 'Link'])
    expect(Object.values(COPY.STATE_WORDS)).toEqual(['Updated', 'Stale', 'Could not be reached', 'Not checked yet', 'Not used here'])
    expect(Object.values(COPY.KIND_WORDS)).toEqual(['Official', 'Measured', 'Estimate', 'Model'])
    expect(COPY.SOURCE_TAB).toBe('Source')
    expect(Object.values(COPY.FIELD_LABELS)).toEqual(['Issuer and product', 'Kind', 'Measured or issued', 'Fetched', 'Detail', 'Known limits', 'Licence and credit', 'Record'])
    expect(COPY.RECORD_LINK).toBe('Forecast record ›')
    expect(COPY.receiptLine({ runId: 'live-1', issued: 'Dec 10, 09:00 PST', members: 31, weather: 'NOAA GFS 31', anchor: 'NOAA HRRR (3 km)' })).toBe(
      'Run live-1, issued Dec 10, 09:00 PST: 31 runs, weather NOAA GFS 31, first hours NOAA HRRR (3 km).',
    )
    expect(COPY.receiptLine({ runId: 'old', issued: 'Oct 1', members: 31, weather: 'NOAA GFS 31', anchor: null })).toBe(
      'Run old, issued Oct 1: 31 runs, weather NOAA GFS 31, first hours: not recorded for runs made before Dec 2026.',
    )
  })

  it('the wording guard catches what it should', () => {
    expect(wordingProblems('This area is safe.')).toEqual(['safe'])
    expect(wordingProblems('That is not an all-clear.')).toEqual([])
    expect(wordingProblems('An all-clear.')).toEqual(['all-clear (not negated)'])
    expect(wordingProblems('Status: green')).toEqual(['green'])
  })

  it('every string of healthCopy.ts passes it', () => {
    const strings = healthCopyStrings()
    expect(strings.length).toBeGreaterThan(60)
    for (const s of strings) expect(wordingProblems(s), s).toEqual([])
  })
})
