// The Public guard of web-model-compare (PLAN-7 §5.5, BRIEF-7 shadow first): with an ECMWF AIFS run selected, the
// Public fire and flood chromes (with their Layers panel open) and the Analysis drawer under the Public preset show no
// "AIFS", "(AI)", "In testing" or the weather-model headings; and a manifest whose newest ready run is AIFS opens the GFS
// run by default (D16, F1: the store opens defaultRunOf, store.test.ts checks the whole path).
import { createElement, type ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import type { ForecastSummary } from '../../api/types'
import { makeForecast, makeManifest, ORIGIN, HOUR, ZONE10 } from '../../location/fixtures.testutil'
import { defaultRunOf } from '../../models/status'
import { useStore } from '../../state/store'
import { useWorkspace } from '../../state/workspace'
import { restoreSsrState, ssrState } from '../ssr.testutil'
import { COMPARE_TAG_LINE, COMPARE_TITLE, OUTLOOK_TITLE } from './modelCopy'

const run = (id: string, ensemble: string, hoursAgo: number): ForecastSummary =>
  ({ run_id: id, status: 'ready', issued_ms: ORIGIN + (100 - hoursAgo) * HOUR, start_ms: ORIGIN + 90 * HOUR, horizon_h: 72, ensemble, members: ensemble === 'gfs025' ? 31 : 51, file: `forecasts/${id}/forecast.json`, anchor: 'hrrr' }) as ForecastSummary
// newest first, as manifests list them: the AIFS run is the newest ready run
const RUNS = [run('aifs-2', 'ecmwf_aifs025', 1), run('gfs-1', 'gfs025', 2), run('ifs-0', 'ecmwf_ifs025', 3)]
const M = makeManifest(ZONE10, { mode: 'live', forecasts: RUNS })
const AIFS_DRIVER = {
  id: 'ecmwf_aifs025',
  label: 'ECMWF AIFS 51 (AI)',
  family: 'ai',
  issuer: 'ECMWF',
  members: 51,
  grid_km: 25,
  step_h: 6,
  status: 'shadow',
  credit: '© 2026 European Centre for Medium-Range Weather Forecasts (ECMWF). Source: www.ecmwf.int.',
  credit_url: 'https://www.ecmwf.int/',
  init_ms: null,
} as const
const AIFS_RUN = makeForecast(M, {
  run_id: 'aifs-2',
  weather: { source: 'open-meteo:ensemble:ecmwf_aifs025', ensemble: 'ecmwf_aifs025', members: 51, anchor: 'hrrr', drivers: [AIFS_DRIVER] } as never,
})
const BANNED = [/AIFS/, /\(AI\)/, /In testing/i, new RegExp(COMPARE_TITLE.replace('?', '\\?')), new RegExp(COMPARE_TAG_LINE), new RegExp(OUTLOOK_TITLE.replace(/[()]/g, '\\$&'))]
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ')
/** Visible text and every attribute a person can reach (tips, labels). */
const reachable = (html: string) => `${text(html)} ${[...html.matchAll(/(?:data-tip|aria-label|title|alt)="([^"]*)"/g)].map((m) => m[1]).join(' ')}`

afterEach(() => restoreSsrState())

function openAifsRun(hazard: 'fire' | 'flood') {
  ssrState(useStore, { incidentId: M.id, manifest: M, summary: M.summary, forecastRunId: 'aifs-2', forecast: AIFS_RUN })
  ssrState(useWorkspace, { workspace: 'map', preset: 'public', hazard, panels: { ...useWorkspace.getInitialState().panels, layers: true, analysis: true } })
}

describe('Public guard (shadow first)', () => {
  it('a manifest whose newest ready run is AIFS opens the GFS run by default', () => {
    expect(RUNS[0].ensemble).toBe('ecmwf_aifs025')
    expect(defaultRunOf(M.forecasts)?.run_id).toBe('gfs-1')
  })

  for (const [name, hazard] of [
    ['PublicFireChrome', 'fire'],
    ['PublicFloodChrome', 'flood'],
  ] as const) {
    it(`${name} with an AIFS run selected shows nothing of the AI model or the comparison`, async () => {
      openAifsRun(hazard)
      const mod = (await import(`../shell/${name}.tsx`)) as Record<string, ComponentType<{ credits: null }>>
      const h = reachable(renderToStaticMarkup(createElement(mod[name], { credits: null })))
      expect(h.length).toBeGreaterThan(200)
      for (const re of BANNED) expect(h, `${name}: ${re}`).not.toMatch(re)
    })
  }

  it('control: the same state under the Command preset does show the run in testing (so the guard above can fail)', async () => {
    openAifsRun('fire')
    ssrState(useWorkspace, { preset: 'command' })
    const { LayersPanel } = await import('../shell/LayersPanel')
    const h = reachable(renderToStaticMarkup(createElement(LayersPanel)))
    expect(h).toMatch(/In testing: not yet scored/)
    expect(h).toMatch(/AIFS/)
  })

  it('the Analysis drawer under the Public preset has no weather-model block', async () => {
    openAifsRun('fire')
    const { AnalysisDrawer } = await import('../shell/AnalysisDrawer')
    const html = renderToStaticMarkup(createElement(AnalysisDrawer))
    expect(html).toContain('Analysis')
    expect(html).not.toContain('data-models-section')
    for (const re of BANNED) expect(reachable(html)).not.toMatch(re)
  })
})
