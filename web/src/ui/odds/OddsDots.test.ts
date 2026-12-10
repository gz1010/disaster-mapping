// The odds dots as rendered (brief 7, PLAN-7 §5.5, §5.6 and §6.3): one dot per run, filled first, the words as the dots'
// text with "model runs" dotted to the glossary, the stops only when given, the hover's short line, the zero note, and
// no mount in any Public file.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import { useWorkspace } from '../../state/workspace'
import { restoreSsrState, ssrState } from '../ssr.testutil'
import { oddsModel } from './odds'
import { OddsDots } from './OddsDots'

const decode = (h: string) => h.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
const text = (h: string) => decode(h.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()
const count = (h: string, re: RegExp) => (h.match(re) ?? []).length

afterEach(() => restoreSsrState())

const HOUR = 3_600_000
const START = Date.UTC(2026, 9, 20, 12)
const fmt = (ms: number) => `T+${(ms - START) / HOUR}h`

describe('OddsDots', () => {
  it('draws one dot per run with the reached runs filled, and the line as its text', () => {
    ssrState(useWorkspace, { workspace: 'map', preset: 'command' })
    const html = renderToStaticMarkup(createElement(OddsDots, { k: 9, n: 31, by: 'Oct 23, 12:00 PDT' }))
    expect(count(html, /class="odds-dot is-on"/g)).toBe(9)
    expect(count(html, /class="odds-dot"/g)).toBe(22)
    expect(text(html)).toBe('9 of 31 model runs reached this spot by Oct 23, 12:00 PDT')
    // the dots are decoration beside the visible line; "model runs" is the glossary term
    expect(html).toMatch(/class="odds-dots"[^>]*aria-hidden="true"/)
    expect(html).toMatch(/<a class="gl-term"[^>]*data-term="runs-reached"[^>]*>model runs<\/a>/)
    expect(html).not.toMatch(/odds-stop/)
  })

  it('51 runs: one row on desktop, rows of 26 on phones', () => {
    ssrState(useWorkspace, { workspace: 'map', preset: 'command' })
    const html = renderToStaticMarkup(createElement(OddsDots, { k: 17, n: 51, by: 'x' }))
    expect(count(html, /class="odds-dot( is-on)?"/g)).toBe(51)
    expect(html).toContain('--odds-cols:51')
    expect(html).toContain('--odds-cols-narrow:26')
  })

  it('zero says it is not an all-clear', () => {
    ssrState(useWorkspace, { workspace: 'map', preset: 'command' })
    const t = text(renderToStaticMarkup(createElement(OddsDots, { k: 0, n: 31, by: 'Oct 23, 12:00 PDT' })))
    expect(t).toBe('0 of 31 model runs reached this spot by Oct 23, 12:00 PDT. Not an all-clear: the model does not simulate firefighting or embers, and outside the modeled area nothing is known.')
    // under the model sentence only the note shows (the sentence gives the count); the dots carry the full line
    const zero = renderToStaticMarkup(createElement(OddsDots, { k: 0, n: 31, by: 'Oct 23, 12:00 PDT', caption: 'zero' }))
    expect(text(zero)).toBe('Not an all-clear: the model does not simulate firefighting or embers, and outside the modeled area nothing is known.')
    expect(zero).toMatch(/role="img" aria-label="0 of 31 model runs reached this spot by Oct 23, 12:00 PDT\. Not an all-clear/)
    expect(text(renderToStaticMarkup(createElement(OddsDots, { k: 4, n: 31, by: 'x', caption: 'zero' })))).toBe('')
  })

  it('under the model sentence with some runs the dots are hidden from screen readers (the sentence says the count: review R8)', () => {
    const some = renderToStaticMarkup(createElement(OddsDots, { k: 29, n: 31, by: 'Oct 23, 12:00 PDT', caption: 'zero' }))
    expect(some).toMatch(/class="odds-dots"[^>]*aria-hidden="true"/)
    expect(some).not.toContain('role="img"')
    expect(some).not.toContain('aria-label=')
  })

  it("Forensic's hover: the short line, small dots, named in full", () => {
    const html = renderToStaticMarkup(createElement(OddsDots, { k: 9, n: 31, by: 'Oct 23, 12:00 PDT', size: 'sm', caption: 'hover' }))
    expect(html).toContain('odds is-sm')
    expect(text(html)).toBe('9 of 31 runs by Oct 23, 12:00 PDT')
    expect(html).toContain('aria-label="9 of 31 model runs reached this spot by Oct 23, 12:00 PDT"')
  })

  it('stops with count layers: +24 h, +48 h and the end, the end chosen first', () => {
    ssrState(useWorkspace, { workspace: 'map', preset: 'command' })
    const m = oddsModel({ k: 9, n: 31, startMs: START, horizonH: 72, leads: [{ leadH: 24, count: 2 }, { leadH: 48, count: 6 }], countLayers: true, fmt })!
    const end = m.stops[2]
    const html = renderToStaticMarkup(createElement(OddsDots, { k: end.k, n: m.n, by: end.by, stops: m.stops }))
    expect(html).toMatch(/role="group" aria-label="Show the count at"/)
    expect(count(html, /class="odds-stop mw-mono"/g)).toBe(3)
    expect(text(html)).toContain('+24 h +48 h End (72 h)')
    expect(html).toMatch(/aria-pressed="true"[^>]*data-tip="Runs that had reached this spot by the end of the run/)
    expect(html).toContain('data-tip="Runs that had reached this spot 24 hours after the run started"')
    expect(html).toContain('aria-label="+24 h: 2 of 31 model runs reached this spot by T+24h"')
    expect(count(html, /class="odds-dot is-on"/g)).toBe(9)
  })

  it('stops without count layers: the end stop alone, with the tip asking for a newer run', () => {
    ssrState(useWorkspace, { workspace: 'map', preset: 'command' })
    const m = oddsModel({ k: 9, n: 31, startMs: START, horizonH: 72, leads: [], countLayers: false, fmt })!
    const html = renderToStaticMarkup(createElement(OddsDots, { k: 9, n: 31, by: m.stops[0].by, stops: m.stops }))
    expect(html).not.toMatch(/\+24 h|\+48 h/)
    expect(html).toContain('data-tip="Counts before the end of the run need a newer run."')
  })
})

describe('never in Public (PLAN-7 §5.5)', () => {
  const sources = import.meta.glob('/src/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }) as Record<string, string>
  it('only Command readout and the Forensic hover mount the dots', () => {
    const users = Object.entries(sources)
      .filter(([p]) => !/\.test\.tsx?$/.test(p) && !p.startsWith('/src/ui/odds/'))
      .filter(([, text]) => /from '(\.\.?\/)+(ui\/)?odds\/OddsDots'/.test(text))
      .map(([p]) => p)
      .sort()
    expect(users).toEqual(['/src/location/CommandReadout.tsx', '/src/scene/overlays/SceneOverlays.tsx'])
  })
})
