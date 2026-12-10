// The weather-model section as mounted (PLAN-7 §5.5): in Command for a live fire, the comparison (closed), then the
// official NWS block, then the model outlook, as separate boxes; a past fire in Forensic has no official block; never in
// Public. The query hooks are replaced by the example answers (they read the shared fetch cache, which has no server
// snapshot).
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { IncidentManifest, WeatherModelsResponse } from '../../api/types'
import { useStore } from '../../state/store'
import { useWorkspace } from '../../state/workspace'
import { restoreSsrState, ssrState } from '../ssr.testutil'
import { COMPARE_TAG_LINE, COMPARE_TITLE, OFFICIAL_NONE, OFFICIAL_TITLE, OUTLOOK_TITLE } from './modelCopy'
import { ModelsSection } from './ModelsSection'

vi.mock('../../official/query', async () => {
  const { FW_COOLEY_LIVE_QUIET } = await import('../../official/__fixtures__/samples')
  return { useJsonQuery: () => ({ data: { ...FW_COOLEY_LIVE_QUIET, incident_id: null }, loading: false, error: null, refresh: () => {} }) }
})
vi.mock('../../state/modelCompare', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../../state/modelCompare')>()
  const outlook = (await import('../../api/__fixtures__/models/fire-weather-outlook-fixture-live.json')).default
  return {
    ...mod,
    useModelCompare: () => ({ data: null, loading: false, error: null, refresh: () => {} }),
    useFireWeatherOutlook: (id: string | null) => ({ data: id ? { ...outlook, incident_id: id } : null, loading: false, error: null, refresh: () => {} }),
  }
})
vi.mock('../../models/registry', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../../models/registry')>()
  const reg = (await import('../../api/__fixtures__/models/weather-models.json')).default as unknown as WeatherModelsResponse
  return { ...mod, useWeatherModels: () => ({ models: reg.models, loading: false, error: null }) }
})

const manifest = (id: string, mode: 'live' | 'historical') => ({ id, mode, status: 'ready', data_sources: [] }) as unknown as IncidentManifest
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()

afterEach(() => restoreSsrState())

describe('ModelsSection', () => {
  it('Command, live fire: the comparison (closed), then the official block, then the model outlook, in separate boxes', () => {
    ssrState(useStore, { manifest: manifest('cedar-canyon-2026', 'live') })
    ssrState(useWorkspace, { workspace: 'map', preset: 'command' })
    const html = renderToStaticMarkup(createElement(ModelsSection, { where: 'command' }))
    const t = text(html)
    const a = t.indexOf(COMPARE_TITLE)
    const b = t.indexOf(OFFICIAL_TITLE)
    const c = t.indexOf(OUTLOOK_TITLE)
    expect(a).toBeGreaterThanOrEqual(0)
    expect(b).toBeGreaterThan(a)
    expect(c).toBeGreaterThan(b)
    expect(t).toContain(COMPARE_TAG_LINE)
    expect(html).toContain('aria-expanded="false"')
    expect(t).toContain(OFFICIAL_NONE)
    // the official box closes before the model box opens: never nested, never merged
    const off = html.indexOf('data-official-block')
    const mod = html.indexOf('data-model-outlook')
    expect(off).toBeGreaterThan(0)
    expect(html.indexOf('</section>', off)).toBeLessThan(mod)
    const officialBox = html.slice(off, html.indexOf('</section>', off))
    expect(text(officialBox)).not.toMatch(/\bmodel|AIFS|\bruns\b|experimental/i)
  })
  it('Command: nothing for a past fire', () => {
    ssrState(useStore, { manifest: manifest('old-fire-2024', 'historical') })
    ssrState(useWorkspace, { workspace: 'map', preset: 'command' })
    expect(renderToStaticMarkup(createElement(ModelsSection, { where: 'command' }))).toBe('')
  })
  it('Forensic, past fire: the comparison and the outlook, no official block', () => {
    ssrState(useStore, { manifest: manifest('old-fire-2024', 'historical') })
    ssrState(useWorkspace, { workspace: 'forensic', preset: 'public' })
    const t = text(renderToStaticMarkup(createElement(ModelsSection, { where: 'forensic' })))
    expect(t).toContain(COMPARE_TITLE)
    expect(t).toContain(OUTLOOK_TITLE)
    expect(t).not.toContain(OFFICIAL_TITLE)
  })
  it('never renders in Public', () => {
    ssrState(useStore, { manifest: manifest('cedar-canyon-2026', 'live') })
    ssrState(useWorkspace, { workspace: 'map', preset: 'public' })
    expect(renderToStaticMarkup(createElement(ModelsSection, { where: 'command' }))).toBe('')
    expect(renderToStaticMarkup(createElement(ModelsSection, { where: 'forensic' }))).toBe('')
  })
})
