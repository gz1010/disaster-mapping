import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { IncidentManifest, IncidentSummary } from '../api/types'
import { EMPTY_CATALOG } from './catalog'
import { playStartsOver } from './runtime'
import { cachedIncidentIds, clearIncidentCache, clearOwnForecastJobs, FOCUS_DEBOUNCE_MS, latestObservationMs, useStore } from './store'
import { useWorkspace } from './workspace'

const summary = (id: string, over: Partial<IncidentSummary> = {}): IncidentSummary =>
  ({ id, name: id, mode: 'live', year: 2026, bundle_status: 'none', acres: 10, lat: 34, lon: -118, started_ms: 0, updated_ms: null, is_active: true, ...over }) as IncidentSummary

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

let calls: { url: string; method: string }[] = []
let handler: (url: string, method: string) => Promise<Response> | Response

beforeEach(() => {
  calls = []
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    calls.push({ url, method })
    return handler(url, method)
  })
  useStore.setState({ incidentId: null, summary: null, manifest: null, job: null, missingIncidentId: null, incidentError: null, catalog: EMPTY_CATALOG })
})

afterEach(() => {
  useStore.getState().closeIncident()
  vi.unstubAllGlobals()
})

describe('selectIncident / closeIncident (brief 2 overview)', () => {
  it('falls back to the overview with a notice when the id is unknown (404)', async () => {
    handler = () => json({ detail: 'Unknown incident' }, 404)
    await useStore.getState().selectIncident('2026-nope-000000')
    const s = useStore.getState()
    expect(s.incidentId).toBeNull()
    expect(s.missingIncidentId).toBe('2026-nope-000000')
    expect(s.incidentError).toBeNull()
    expect(s.incidentLoading).toBe(false)
  })

  it('never builds unless asked explicitly', async () => {
    handler = (url, method) => (method === 'POST' ? json({ id: 'j1', kind: 'build', incident_id: 'a', status: 'queued', progress: 0, step: 'queued', message: '', created_ms: 0, started_ms: null, finished_ms: null, error: null, result: null }) : json({ summary: summary('a'), manifest: null, job: null }))
    await useStore.getState().selectIncident('a')
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(0)
    useStore.getState().closeIncident()
    await useStore.getState().selectIncident('a', { autoBuild: true })
    await vi.waitFor(() => expect(calls.filter((c) => c.method === 'POST').map((c) => c.url)).toEqual(['/api/incidents/a/build?force=false']))
    expect(useStore.getState().missingIncidentId).toBeNull()
  })

  it('closeIncident clears the fire and drops a late answer for it', async () => {
    let release: () => void = () => undefined
    handler = () => new Promise<Response>((resolve) => (release = () => resolve(json({ summary: summary('slow'), manifest: null, job: null }))))
    const p = useStore.getState().selectIncident('slow')
    expect(useStore.getState().incidentId).toBe('slow')
    useStore.getState().closeIncident()
    release()
    await p
    const s = useStore.getState()
    expect(s.incidentId).toBeNull()
    expect(s.summary).toBeNull()
    expect(s.incidentLoading).toBe(false)
  })
})

describe('loadCatalog (brief 2 lists)', () => {
  it('asks for the 2026 season and the 2025 list explicitly and applies each list', async () => {
    handler = (url) => {
      if (url.includes('mode=live')) return json({ mode: 'live', updated_ms: 1, incidents: [summary('2026-a')] })
      if (url.includes('year=2026')) return json({ mode: 'historical', updated_ms: 2, incidents: [summary('2026-a', { mode: 'historical' }), summary('2026-b', { mode: 'historical', is_active: false })] })
      return json({ mode: 'historical', updated_ms: 3, incidents: [summary('2025-c', { mode: 'historical', year: 2025 })] })
    }
    await useStore.getState().loadCatalog()
    const urls = calls.map((c) => c.url).sort()
    expect(urls).toEqual(['/api/incidents?mode=historical&min_acres=300&year=2025', '/api/incidents?mode=historical&min_acres=300&year=2026', '/api/incidents?mode=live'])
    const c = useStore.getState().catalog
    expect([c.live.length, c.season.length, c.historical.length]).toEqual([1, 2, 1])
    expect(c.updatedMs).toEqual({ live: 1, season: 2, historical: 3 })
    expect(c.loading).toBe(false)
  })

  it('reloads one list on request and records its error without emptying the others', async () => {
    handler = () => json({ mode: 'live', updated_ms: 1, incidents: [summary('2026-a')] })
    await useStore.getState().loadCatalog({ lists: ['live'] })
    handler = () => json({ detail: 'down' }, 502)
    await useStore.getState().loadCatalog({ modes: ['live'] })
    const c = useStore.getState().catalog
    expect(c.live).toHaveLength(1)
    expect(c.listErrors.live).toMatch(/502/)
    expect(calls.every((x) => x.url === '/api/incidents?mode=live')).toBe(true)
  })
})

const H = 3_600_000
const manifest = (id: string, mode: 'live' | 'historical' = 'historical', built = 1): IncidentManifest =>
  ({
    id,
    name: id,
    mode,
    status: 'ready',
    built_ms: built,
    time_range: { start_ms: 0, end_ms: 100 * H, now_ms: mode === 'live' ? 90 * H : 100 * H },
    forecasts: [],
    default_profile_path: [],
    layers: {},
    grid: { bbox_lonlat: [-118.2, 34.1, -118.0, 34.3] },
    data_sources: [],
    warnings: [],
  }) as unknown as IncidentManifest

/** A fake API: two prepared fires (a, b) and one without an analysis (u). */
function api(url: string, method: string): Response {
  if (method === 'POST') return json({ detail: 'no builds in this test' }, 500)
  const m = /\/api\/incidents\/([^/?]+)$/.exec(url)
  if (m) {
    const id = decodeURIComponent(m[1])
    if (id === 'u') return json({ summary: summary('u', { bundle_status: 'none' }), manifest: null, job: null })
    return json({ summary: summary(id, { mode: 'historical', bundle_status: 'ready' }), manifest: manifest(id), job: null })
  }
  if (url.includes('/api/bundles/')) return json({})
  return json({ detail: 'unexpected' }, 404)
}

describe('focusIncidentFromMap (decision 10) vs explicit opens', () => {
  beforeEach(() => {
    clearIncidentCache()
    handler = api
    useStore.setState({
      catalog: { ...EMPTY_CATALOG, season: [summary('a', { bundle_status: 'ready' }), summary('b', { bundle_status: 'ready' }), summary('u', { bundle_status: 'none' })] },
      incidentSource: null,
    })
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  const settle = async () => {
    await vi.advanceTimersByTimeAsync(FOCUS_DEBOUNCE_MS + 10)
    await vi.waitFor(() => expect(useStore.getState().incidentLoading).toBe(false))
  }

  it('focuses a prepared fire after the debounce, on its latest observation, without a build', async () => {
    useStore.getState().focusIncidentFromMap('a')
    expect(useStore.getState().incidentId).toBeNull() // debounced: nothing shown yet
    await settle()
    const s = useStore.getState()
    expect([s.incidentId, s.incidentSource]).toEqual(['a', 'zoom'])
    expect(s.timeMs).toBe(100 * H) // historical: the end of the observed record
    expect(s.focusTimeMs).toBe(100 * H)
    expect(calls.some((c) => c.method === 'POST')).toBe(false)
  })

  it('ignores fires without an analysis and quick zooms in and out', async () => {
    useStore.getState().focusIncidentFromMap('u')
    await settle()
    expect(useStore.getState().incidentId).toBeNull()
    useStore.getState().focusIncidentFromMap('a')
    await vi.advanceTimersByTimeAsync(FOCUS_DEBOUNCE_MS / 2)
    useStore.getState().focusIncidentFromMap(null) // zoomed back out before the focus applied
    await settle()
    expect(useStore.getState().incidentId).toBeNull()
    expect(calls.filter((c) => c.url.includes('/api/incidents/'))).toHaveLength(0)
  })

  it('returns to the overview on zoom-out, keeps the selection, and re-focuses from the cache without refetching files', async () => {
    useWorkspace.getState().selectLocation({ lat: 34.2, lon: -118.1, source: 'event', eventId: 'e1' })
    useStore.getState().focusIncidentFromMap('a')
    await settle()
    useStore.getState().focusIncidentFromMap(null)
    await settle()
    let s = useStore.getState()
    expect([s.incidentId, s.incidentSource, s.manifest]).toEqual([null, 'zoom', null])
    expect(cachedIncidentIds()).toEqual(['a'])
    expect(useWorkspace.getState().selection?.eventId).toBe('e1') // zoom transitions keep every selection
    calls = []
    useStore.getState().focusIncidentFromMap('a')
    await vi.advanceTimersByTimeAsync(FOCUS_DEBOUNCE_MS + 10)
    s = useStore.getState()
    expect(s.manifest?.id).toBe('a') // shown at once, from the cache
    await settle()
    expect(calls.filter((c) => c.url.includes('/api/bundles/'))).toHaveLength(0) // same build: no file refetch
    expect(calls.filter((c) => /\/api\/incidents\/a$/.test(c.url))).toHaveLength(1) // revalidated once
  })

  it('explicit opens use their own time rule and source, and cancel a pending focus', async () => {
    useStore.getState().focusIncidentFromMap('b')
    await useStore.getState().selectIncident('a', { source: 'card' })
    await settle()
    const s = useStore.getState()
    expect([s.incidentId, s.incidentSource]).toEqual(['a', 'card'])
    expect(s.timeMs).toBe(40 * H) // historical default: start + 40 %
    expect(s.focusTimeMs).toBeNull()
    useStore.getState().closeIncident()
    expect(useStore.getState().incidentSource).toBeNull()
  })

  it("leaving a past fire returns the overview to now: live mode at the current time, never the closed fire's replay time (review round 2, N3)", async () => {
    await useStore.getState().selectIncident('a', { source: 'card' })
    await settle()
    expect([useStore.getState().mode, useStore.getState().timeMs]).toEqual(['historical', 40 * H])
    await vi.advanceTimersByTimeAsync(60_000)
    useStore.getState().closeIncident()
    let s = useStore.getState()
    expect([s.incidentId, s.mode, s.timeMs]).toEqual([null, 'live', Date.now()])
    // zoom-out too
    useStore.getState().focusIncidentFromMap('b')
    await settle()
    expect(useStore.getState().mode).toBe('historical')
    const zoomedOut = Date.now()
    useStore.getState().focusIncidentFromMap(null)
    await settle()
    s = useStore.getState()
    expect([s.incidentId, s.incidentSource, s.mode]).toEqual([null, 'zoom', 'live'])
    expect(s.timeMs).toBeGreaterThanOrEqual(zoomedOut + FOCUS_DEBOUNCE_MS) // applied after the debounce, at that time
    expect(s.timeMs).toBeLessThanOrEqual(Date.now())
    // a fire without a ready analysis opened next keeps the current time, not the closed fire's (it sets none itself)
    await useStore.getState().selectIncident('a', { source: 'card' })
    await settle()
    useStore.getState().closeIncident()
    const closedAt = Date.now()
    await useStore.getState().selectIncident('u', { source: 'link' })
    await settle()
    expect(useStore.getState().timeMs).toBe(closedAt)
    expect(useStore.getState().timeMs).not.toBe(40 * H)
  })

  it('keeps at most four fires cached, least recently used out first', async () => {
    const ids = ['a', 'b', 'c', 'd', 'e']
    useStore.setState({ catalog: { ...EMPTY_CATALOG, season: ids.map((id) => summary(id, { bundle_status: 'ready' })) } })
    for (const id of ids) {
      useStore.getState().focusIncidentFromMap(id)
      await settle()
    }
    useStore.getState().focusIncidentFromMap(null)
    await settle()
    expect(cachedIncidentIds()).toEqual(['b', 'c', 'd', 'e'])
  })
})

describe('latest observation and Play after a zoom focus', () => {
  it('uses the newest data: live now_ms, historical the end of the record', () => {
    expect(latestObservationMs(manifest('x', 'live'))).toBe(90 * H)
    expect(latestObservationMs(manifest('x'))).toBe(100 * H)
  })

  it('starts Play from the window start while the time is still the focus time', () => {
    const w = { startMs: 0, endMs: 172 * H }
    expect(playStartsOver(100 * H, w, 100 * H)).toBe(true)
    expect(playStartsOver(100 * H, w, null)).toBe(false)
    expect(playStartsOver(50 * H, w, 100 * H)).toBe(false) // the user moved the time
    expect(playStartsOver(172 * H, w, null)).toBe(true)
  })
})

describe('camera hand-off heading (brief 4, CONTRACT §15.3)', () => {
  it('flyToLocal carries a compass heading only when one is given', () => {
    useStore.setState({ flyTo: null })
    useStore.getState().flyToLocal(10, 20, 500)
    expect(useStore.getState().flyTo).toEqual({ x: 10, z: 20, distance: 500, nonce: 1 })
    expect('bearingDeg' in (useStore.getState().flyTo ?? {})).toBe(false)
    useStore.getState().flyToLocal(10, 20, 500, 35)
    expect(useStore.getState().flyTo).toEqual({ x: 10, z: 20, distance: 500, bearingDeg: 35, nonce: 2 })
    useStore.getState().flyToLocal(1, 2, undefined, Number.NaN)
    expect(useStore.getState().flyTo?.bearingDeg).toBeUndefined()
  })
})

describe('brief 7 (D16, critique F1): the default run is never a model in testing', () => {
  const run = (run_id: string, ensemble: string, issued_ms: number) => ({ run_id, status: 'ready', issued_ms, start_ms: 50 * H, horizon_h: 24, ensemble, members: 31, file: `forecasts/${run_id}/forecast.json` })
  const forecastFile = (run_id: string, ensemble: string) => ({ run_id, issued_ms: 0, start_ms: 50 * H, horizon_h: 24, ensemble, layers: {}, series: { t_ms: [] } })
  const withRuns = (id: string, forecasts: unknown[], built = 1) => ({ ...manifest(id, 'historical', built), forecasts }) as unknown as IncidentManifest
  let runs: unknown[] = []
  const job = (over: Record<string, unknown>) => ({ id: 'j7', kind: 'forecast', incident_id: 'f7', status: 'done', progress: 1, step: 'done', message: '', created_ms: 0, started_ms: 0, finished_ms: 0, error: null, result: null, ...over })

  beforeEach(() => {
    clearIncidentCache()
    runs = [run('aifs-2', 'ecmwf_aifs025', 3), run('gfs-1', 'gfs025', 2), run('ifs-0', 'ecmwf_ifs025', 1)]
    handler = (url, method) => {
      if (method === 'POST' && url.includes('/forecast')) {
        // a person started an AIFS run in Forensic: the job is done at once and names its own run
        runs = [run('aifs-3', 'ecmwf_aifs025', 4), ...runs]
        return json(job({ result: { run_id: 'aifs-3' } }))
      }
      const m = /\/api\/incidents\/([^/?]+)$/.exec(url)
      if (m) return json({ summary: summary('f7', { mode: 'historical', bundle_status: 'ready' }), manifest: withRuns('f7', runs), job: null })
      const f = /forecasts\/([^/]+)\/forecast\.json/.exec(url)
      if (f) return json(forecastFile(f[1], f[1].startsWith('aifs') ? 'ecmwf_aifs025' : 'gfs025'))
      if (url.includes('/api/bundles/')) return json({})
      return json({ detail: 'unexpected' }, 404)
    }
  })

  it('opens the newest GFS run when the newest ready run is AIFS', async () => {
    await useStore.getState().selectIncident('f7', { source: 'card' })
    await vi.waitFor(() => expect(useStore.getState().forecast?.run_id).toBe('gfs-1'))
    expect(useStore.getState().forecastRunId).toBe('gfs-1')
  })

  it("still opens a forecast job's own AIFS result", async () => {
    await useStore.getState().selectIncident('f7', { source: 'card' })
    await vi.waitFor(() => expect(useStore.getState().forecastRunId).toBe('gfs-1'))
    await useStore.getState().startForecast({ ensemble: 'ecmwf_aifs025' } as never)
    await vi.waitFor(() => expect(useStore.getState().forecast?.run_id).toBe('aifs-3'))
    expect(useStore.getState().forecastRunId).toBe('aifs-3')
  })

  it('keeps a run a person picked, even an AIFS run, when the manifest refreshes', async () => {
    await useStore.getState().selectIncident('f7', { source: 'card' })
    await vi.waitFor(() => expect(useStore.getState().forecastRunId).toBe('gfs-1'))
    await useStore.getState().selectForecast('aifs-2')
    await useStore.getState().refreshManifest()
    expect(useStore.getState().forecastRunId).toBe('aifs-2')
  })

  it('opens no run by default when only AIFS runs exist', async () => {
    runs = [run('aifs-1', 'ecmwf_aifs025', 2), run('aifs-0', 'ecmwf_aifs025', 1)]
    await useStore.getState().selectIncident('f7', { source: 'card' })
    await vi.waitFor(() => expect(useStore.getState().incidentLoading).toBe(false))
    expect(useStore.getState().forecastRunId).toBeNull()
    expect(useStore.getState().forecast).toBeNull()
  })

  it('a live refresh with no run shown picks the default run, not a newer AIFS run', async () => {
    runs = [run('aifs-1', 'ecmwf_aifs025', 2)]
    await useStore.getState().selectIncident('f7', { source: 'card' })
    await vi.waitFor(() => expect(useStore.getState().incidentLoading).toBe(false))
    expect(useStore.getState().forecastRunId).toBeNull()
    // the live loop adds a GFS run (same build): the refresh opens it, never the AIFS run
    runs = [run('aifs-1', 'ecmwf_aifs025', 2), run('gfs-5', 'gfs025', 1)]
    await useStore.getState().refreshManifest()
    await vi.waitFor(() => expect(useStore.getState().forecastRunId).toBe('gfs-5'))
  })
})

describe('brief 7 review R1: a forecast job this tab did not start never switches the shown run (D16)', () => {
  const run = (run_id: string, ensemble: string, issued_ms: number) => ({ run_id, status: 'ready', issued_ms, start_ms: 50 * H, horizon_h: 24, ensemble, members: 31, file: `forecasts/${run_id}/forecast.json` })
  const withRuns = (forecasts: unknown[]) => ({ ...manifest('f8', 'historical', 1), forecasts }) as unknown as IncidentManifest
  const forecastJob = (id: string, status: string, run_id: string | null) => ({
    id, kind: 'forecast', incident_id: 'f8', status, progress: status === 'done' ? 1 : 0.5, step: status, message: '', created_ms: 0, started_ms: 0,
    finished_ms: status === 'done' ? 1 : null, error: null, result: status === 'done' && run_id ? { run_id } : null,
  })
  let runs: unknown[] = []
  /** The fire's active job as the server reports it (`detail.job`), and the run it makes when it finishes. */
  let active: { id: string; makes: [string, string] } | null = null
  let finished = false

  beforeEach(() => {
    clearIncidentCache()
    clearOwnForecastJobs()
    runs = [run('gfs-1', 'gfs025', 2)]
    active = null
    finished = false
    handler = (url, method) => {
      if (method === 'POST' && url.includes('/forecast')) {
        // the server hands back the running job when there is one (another person's), else starts this tab's own
        if (!active) active = { id: 'mine-1', makes: ['aifs-5', 'ecmwf_aifs025'] }
        return json(forecastJob(active.id, 'running', null))
      }
      const j = /\/api\/jobs\/([^/?]+)$/.exec(url)
      if (j && active && j[1] === active.id) {
        // the job finishes: its run is now in the manifest, newest first
        const [rid, ens] = active.makes
        if (!finished) runs = [run(rid, ens, 9), ...runs]
        finished = true
        return json(forecastJob(active.id, 'done', rid))
      }
      if (/\/api\/incidents\/[^/?]+$/.test(url)) {
        const job = active && !finished ? forecastJob(active.id, 'running', null) : null
        return json({ summary: summary('f8', { mode: 'historical', bundle_status: 'ready' }), manifest: withRuns(runs), job })
      }
      const f = /forecasts\/([^/]+)\/forecast\.json/.exec(url)
      if (f) return json({ run_id: f[1], issued_ms: 0, start_ms: 50 * H, horizon_h: 24, ensemble: f[1].startsWith('aifs') ? 'ecmwf_aifs025' : 'gfs025', layers: {}, series: { t_ms: [] } })
      if (url.includes('/api/bundles/')) return json({})
      return json({ detail: 'unexpected' }, 404)
    }
  })

  const jobDone = () => vi.waitFor(() => expect(useStore.getState().job?.status).toBe('done'), { timeout: 5000 })

  it("a viewer on GFS stays on GFS when a refresh adopts another person's AIFS job and it finishes", async () => {
    await useStore.getState().selectIncident('f8', { source: 'card' })
    await vi.waitFor(() => expect(useStore.getState().forecastRunId).toBe('gfs-1'))
    // someone else (another tab or person, in Forensic) starts an AIFS run; this viewer's live refresh sees the job
    active = { id: 'other-aifs', makes: ['aifs-9', 'ecmwf_aifs025'] }
    await useStore.getState().refreshManifest()
    await jobDone()
    await vi.waitFor(() => expect(useStore.getState().manifest?.forecasts[0].run_id).toBe('aifs-9'))
    expect(useStore.getState().forecastRunId).toBe('gfs-1')
    expect(useStore.getState().forecast?.run_id).toBe('gfs-1')
  }, 10_000)

  it("a viewer who opens the fire while another person's AIFS job runs ends on the default run, not the AIFS run", async () => {
    active = { id: 'other-aifs', makes: ['aifs-9', 'ecmwf_aifs025'] }
    await useStore.getState().selectIncident('f8', { source: 'card' })
    await jobDone()
    await vi.waitFor(() => expect(useStore.getState().manifest?.forecasts[0].run_id).toBe('aifs-9'))
    expect(useStore.getState().forecastRunId).toBe('gfs-1')
  }, 10_000)

  it("another person's GFS job does not move a viewer off the run they are reading", async () => {
    runs = [run('gfs-1', 'gfs025', 2), run('ifs-0', 'ecmwf_ifs025', 1)]
    await useStore.getState().selectIncident('f8', { source: 'card' })
    await vi.waitFor(() => expect(useStore.getState().forecastRunId).toBe('gfs-1'))
    await useStore.getState().selectForecast('ifs-0')
    active = { id: 'other-gfs', makes: ['gfs-7', 'gfs025'] }
    await useStore.getState().refreshManifest()
    await jobDone()
    expect(useStore.getState().forecastRunId).toBe('ifs-0')
  }, 10_000)

  it("the viewer's own AIFS job (started here, followed by polling) still opens its run", async () => {
    await useStore.getState().selectIncident('f8', { source: 'card' })
    await vi.waitFor(() => expect(useStore.getState().forecastRunId).toBe('gfs-1'))
    await useStore.getState().startForecast({ ensemble: 'ecmwf_aifs025' } as never)
    await jobDone()
    await vi.waitFor(() => expect(useStore.getState().forecastRunId).toBe('aifs-5'))
    expect(useStore.getState().forecast?.run_id).toBe('aifs-5')
  }, 10_000)

  it("the viewer's own job still opens its run after leaving the fire and coming back while it runs", async () => {
    await useStore.getState().selectIncident('f8', { source: 'card' })
    await vi.waitFor(() => expect(useStore.getState().forecastRunId).toBe('gfs-1'))
    active = { id: 'mine-2', makes: ['gfs-6', 'gfs025'] }
    finished = false
    // the server starts this tab's job (mine-2) for the request
    const started = await useStore.getState().startForecast({ ensemble: 'gfs025' } as never)
    expect(started?.id).toBe('mine-2')
    useStore.getState().closeIncident()
    await useStore.getState().selectIncident('f8', { source: 'card' })
    await jobDone()
    await vi.waitFor(() => expect(useStore.getState().forecastRunId).toBe('gfs-6'))
  }, 10_000)

  it('a reload while its own job runs still opens its run: the ids are kept in sessionStorage', async () => {
    const saved = new Map<string, string>()
    vi.stubGlobal('sessionStorage', { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v) })
    await useStore.getState().selectIncident('f8', { source: 'card' })
    await vi.waitFor(() => expect(useStore.getState().forecastRunId).toBe('gfs-1'))
    active = { id: 'mine-3', makes: ['aifs-4', 'ecmwf_aifs025'] }
    await useStore.getState().startForecast({ ensemble: 'ecmwf_aifs025' } as never)
    expect(JSON.parse(saved.get('fire3d.ownForecastJobs') ?? '[]')).toEqual([['mine-3', true]])
    useStore.getState().closeIncident()
    // the reload: a fresh copy of the store reads the list back and opens the run when the job finishes
    vi.resetModules()
    const fresh = await import('./store')
    await fresh.useStore.getState().selectIncident('f8', { source: 'card' })
    await vi.waitFor(() => expect(fresh.useStore.getState().job?.status).toBe('done'), { timeout: 5000 })
    await vi.waitFor(() => expect(fresh.useStore.getState().forecastRunId).toBe('aifs-4'))
    expect(JSON.parse(saved.get('fire3d.ownForecastJobs') ?? '[]')).toEqual([])
    fresh.useStore.getState().closeIncident()
  }, 10_000)

  it("a GFS request that the server answers with another person's running AIFS job does not open the AIFS run", async () => {
    await useStore.getState().selectIncident('f8', { source: 'card' })
    await vi.waitFor(() => expect(useStore.getState().forecastRunId).toBe('gfs-1'))
    active = { id: 'other-aifs', makes: ['aifs-9', 'ecmwf_aifs025'] }
    const joined = await useStore.getState().startForecast({ ensemble: 'gfs025' } as never)
    expect(joined?.id).toBe('other-aifs')
    await jobDone()
    await vi.waitFor(() => expect(useStore.getState().manifest?.forecasts[0].run_id).toBe('aifs-9'))
    expect(useStore.getState().forecastRunId).toBe('gfs-1')
  }, 10_000)
})
