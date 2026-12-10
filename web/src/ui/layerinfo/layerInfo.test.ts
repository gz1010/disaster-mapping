// Layer "i" cards (brief 7, PLAN-7 §6.5 "Layer cards", §7.4 M2-M3): the plan's lines word for word, three per card,
// "Shown: {time}" at the end of How old, the dotted words once per card and never a model-only word in Public, an "i"
// on every legend and layer row whose key has a card, and the wording guard (never "safe" or "low risk", no all-clear,
// neutral about AI, plain words).
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import { useStore } from '../../state/store'
import { DEFAULT_PANELS, useWorkspace } from '../../state/workspace'
import { GLOSSARY_TERMS, MODEL_ONLY_VIEWS } from '../glossary/glossaryTerms'
import { FloodLayersTab } from '../forensic-flood/FloodLayersTab'
import { LayersTab } from '../LayersTab'
import { FloodLayersPanel } from '../shell/FloodLayersPanel'
import { LayersPanel } from '../shell/LayersPanel'
import { restoreSsrState, ssrState } from '../ssr.testutil'
import { cardLines, cardTermOf } from './cardLines'
import { HOW_TO_READ, HOW_TO_READ_TAB, howOldLine, howToReadLabel, LINE_LABELS } from './howToRead'
import { LayerInfoButton } from './LayerInfoButton'
import { LayerInfoCardBody } from './LayerInfoCard'
import {
  EXTRAS_LAYER_INFO,
  FLOOD_FORENSIC_LAYER_INFO,
  FLOOD_LAYER_INFO,
  FORENSIC_LAYER_INFO,
  isLayerInfoKey,
  LAYER_INFO_KEYS,
  layerInfoTabs,
  MAP_LAYER_INFO,
  type LayerInfoKey,
} from './layerInfoKeys'

afterEach(() => restoreSsrState())

const html = (el: ReturnType<typeof createElement>) => renderToStaticMarkup(el)
const words = (h: string) => h.replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&amp;/g, '&')

/** Model-only term ids (the six of D17). */
const MODEL_ONLY = GLOSSARY_TERMS.filter((t) => t.views.join() === MODEL_ONLY_VIEWS.join()).map((t) => t.id)

// ------------------------------------------------------------------------------------------------ wording guard
/** Words the cards and the glossary never use (CLAUDE.md, PLAN-7 §6.5): "safe", "low risk", an all-clear (only "is not
 *  an all-clear" / "That is not an all-clear"), the reference demo's name, and words that rank AI models. */
const BANNED: { name: string; re: RegExp }[] = [
  { name: 'safe', re: /\bsafe(ty|ly)?\b/i },
  { name: 'low risk', re: /\blow[- ]risk\b/i },
  { name: 'all-clear (not negated)', re: /(?<!\bnot an )\ball[- ]clear\b/i },
  { name: 'reference demo name', re: /fire\s*trace/i },
  { name: 'better', re: /\bbetter\b/i },
  { name: 'smarter', re: /\bsmarter\b/i },
  { name: 'advanced', re: /\badvanced\b/i },
  { name: 'cutting-edge', re: /\bcutting[- ]edge\b/i },
  { name: 'more accurate', re: /\bmore accurate\b/i },
]

function wordingProblems(text: string): string[] {
  return BANNED.filter((b) => b.re.test(text)).map((b) => b.name)
}

describe('wording guard', () => {
  it('catches each banned phrase and lets "not an all-clear" through', () => {
    expect(wordingProblems('This area is safe.')).toEqual(['safe'])
    expect(wordingProblems('Low risk here')).toEqual(['low risk'])
    expect(wordingProblems('An all-clear was given.')).toEqual(['all-clear (not negated)'])
    expect(wordingProblems('No zone shown is not an all-clear.')).toEqual([])
    expect(wordingProblems('A smarter, more accurate AI model')).toEqual(['smarter', 'more accurate'])
    // the name is built from parts so it never appears in the code (CLAUDE.md naming rule)
    expect(wordingProblems(['Fire', 'Trace'].join(''))).toEqual(['reference demo name'])
  })

  it('every card line, label and tab name is free of the banned phrases', () => {
    for (const k of LAYER_INFO_KEYS) {
      const h = HOW_TO_READ[k]
      for (const line of [h.is, h.isNot, h.howOld]) expect(wordingProblems(line), `${k}: ${line}`).toEqual([])
    }
    expect(wordingProblems([HOW_TO_READ_TAB, ...Object.values(LINE_LABELS)].join(' '))).toEqual([])
  })

  it("every glossary name, definition and tip is free of them too (an agency's quoted words are its own, word for word)", () => {
    for (const t of GLOSSARY_TERMS) {
      const text = [t.name, t.definition, t.tip ?? ''].join(' ')
      expect(wordingProblems(text), t.id).toEqual([])
    }
  })

  it('cards about AI or model output stay neutral: model output is "experimental", never advice', () => {
    expect(HOW_TO_READ.forecast.is).toMatch(/^Experimental model output/)
    expect(HOW_TO_READ.forecast.isNot).toContain('advice on when to leave')
    expect(HOW_TO_READ.forecast.isNot).toContain('Outside the modeled area nothing is known.')
    expect(HOW_TO_READ.model.is).toMatch(/^Experimental model output/)
  })
})

// ------------------------------------------------------------------------------------------------ the lines
describe('card lines (PLAN-7 §6.5 table)', () => {
  it('every key has a card with three non-empty sentences', () => {
    expect(Object.keys(HOW_TO_READ).sort()).toEqual([...LAYER_INFO_KEYS].sort())
    for (const k of LAYER_INFO_KEYS) {
      const h = HOW_TO_READ[k]
      for (const line of [h.is, h.isNot, h.howOld]) {
        expect(line.trim().length, k).toBeGreaterThan(8)
        expect(line, k).toMatch(/[.]$/)
      }
    }
  })

  it('keeps the plan\'s words (spot checks across fire, official, flood and Forensic rows)', () => {
    expect(HOW_TO_READ.perimeters).toEqual({
      is: 'Fire outlines that agencies mapped, each with its own time.',
      isNot: 'The fire now: a perimeter shows the fire when it was mapped.',
      howOld: 'Hours to days old; each outline carries its time.',
    })
    expect(HOW_TO_READ.evacuation.isNot).toBe('Available everywhere: only some states publish them in a form the app can read. No zone shown is not an all-clear.')
    expect(HOW_TO_READ['nws-fire-weather'].isNot).toBe("Every fire-weather danger, or the model's view. No outline is not an all-clear.")
    expect(HOW_TO_READ.warnings.isNot).toBe('A map of where water is. No product is not an all-clear.')
    expect(HOW_TO_READ.satellite.howOld).toBe('NASA lists a pass 2 to 4 days after it was taken.')
    expect(HOW_TO_READ.detections.is).toBe('Places where satellites saw unusual heat, each a square of 375 m to 2 km.')
    expect(HOW_TO_READ.depth.isNot).toBe('Measured depth; often off by a metre or more.')
    // one row of the table serves several keys
    expect(HOW_TO_READ.observedFire).toBe(HOW_TO_READ.observed)
    expect(HOW_TO_READ.naip).toBe(HOW_TO_READ.imagery)
    expect(HOW_TO_READ.modelHighFlow).toBe(HOW_TO_READ.model)
    for (const k of ['lattice', 'contours', 'telemetry', 'profilePath'] as const) expect(HOW_TO_READ[k].is).toMatch(/^Drawing aids/)
  })

  it('How old ends with the layer\'s own time when known', () => {
    expect(howOldLine('Hours to days old; each outline carries its time.', 'Dec 9, 4:10 PM PST')).toBe('Hours to days old; each outline carries its time. Shown: Dec 9, 4:10 PM PST.')
    expect(howOldLine('From the elevation data.', null)).toBe('From the elevation data.')
    expect(howOldLine('From the elevation data.', '  ')).toBe('From the elevation data.')
  })

  it('marks each glossary word once across a card, and never a model-only word in Public', () => {
    const lines = cardLines('observed', null, 'command')
    expect(lines.map((l) => l.label)).toEqual(['Is', 'Is not', 'How old'])
    const ids = lines.flatMap((l) => l.pieces.filter((p) => typeof p !== 'string').map((p) => (p as { id: string }).id))
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids).toContain('heat-detection')
    expect(ids).toContain('perimeter')
    for (const k of LAYER_INFO_KEYS)
      for (const l of cardLines(k, 'Dec 9', 'public')) for (const p of l.pieces) if (typeof p !== 'string') expect(MODEL_ONLY, `${k}: ${p.id}`).not.toContain(p.id)
  })

  it("finds the row's own glossary word for the card's link", () => {
    expect(cardTermOf('Mapped perimeters', 'command')).toBe('perimeter')
    expect(cardTermOf('Satellite heat detections', 'public')).toBe('heat-detection')
    expect(cardTermOf('Public cameras', 'command')).toBeNull()
  })

  it('has one tab now, "How to read" (web-data-health adds "Source")', () => {
    for (const k of LAYER_INFO_KEYS) expect(layerInfoTabs(k)).toEqual([{ id: 'how', label: 'How to read' }])
  })
})

// ------------------------------------------------------------------------------------------------ keys
describe('keys: every layer key of every panel has a card', () => {
  it('map, Forensic, flood, Forensic flood and optional-source keys all lead to a card', () => {
    for (const m of [MAP_LAYER_INFO, FORENSIC_LAYER_INFO, FLOOD_LAYER_INFO, FLOOD_FORENSIC_LAYER_INFO, EXTRAS_LAYER_INFO])
      for (const v of Object.values(m) as LayerInfoKey[]) {
        expect(isLayerInfoKey(v)).toBe(true)
        expect(HOW_TO_READ[v]).toBeDefined()
      }
    expect(EXTRAS_LAYER_INFO.fireWeather).toBe('nws-fire-weather')
    expect(isLayerInfoKey('nope')).toBe(false)
  })
})

// ------------------------------------------------------------------------------------------------ markup
describe('the "i" and the card', () => {
  it('the "i" is a button named "How to read: {layer}" that opens a dialog', () => {
    ssrState(useWorkspace, { preset: 'command' })
    const h = html(createElement(LayerInfoButton, { layer: 'perimeters', label: 'Mapped perimeters' }))
    expect(h).toMatch(/^<button type="button" class="li-btn"/)
    expect(h).toContain(`aria-label="${howToReadLabel('Mapped perimeters')}"`)
    expect(h).toContain('aria-haspopup="dialog"')
    expect(h).toContain('aria-expanded="false"')
    expect(h).toContain('data-layer-info="perimeters"')
    expect(h).toContain('data-tip="How to read: Mapped perimeters"')
  })

  it('the card: title, close, "How to read", three lines with dotted words, "Shown" and the row\'s word in the glossary', () => {
    ssrState(useWorkspace, { preset: 'command' })
    const h = html(createElement(LayerInfoCardBody, { layer: 'perimeters', label: 'Mapped perimeters', shown: 'Dec 9, 4:10 PM PST', onClose: () => undefined, titleId: 't', titleRef: { current: null } }))
    expect(h).toContain('<h2 class="li-title" id="t" tabindex="-1">Mapped perimeters</h2>')
    expect(h).toContain('aria-label="Close: Mapped perimeters"')
    expect(h).toContain('<p class="li-tab-one">How to read</p>')
    expect((h.match(/<dt>/g) ?? []).length).toBe(3)
    expect(words(h)).toContain('Is notThe fire now: a perimeter shows the fire when it was mapped.')
    expect(words(h)).toContain('How oldHours to days old; each outline carries its time. Shown: Dec 9, 4:10 PM PST.')
    expect(h).toContain('data-term="perimeter"')
    expect(h).toContain('href="?page=glossary&amp;term=perimeter">Words explained: Perimeter ›</a>')
  })

  it('in Public a card shows no model-only word as a glossary word', () => {
    ssrState(useWorkspace, { preset: 'public' })
    for (const k of LAYER_INFO_KEYS) {
      const h = html(createElement(LayerInfoCardBody, { layer: k, label: k, onClose: () => undefined, titleId: 't', titleRef: { current: null } }))
      for (const id of MODEL_ONLY) expect(h, `${k}: ${id}`).not.toContain(`data-term="${id}"`)
    }
  })
})

/** The rows and the "i"s of a rendered panel. */
function infoOf(h: string): string[] {
  return [...h.matchAll(/data-layer-info="([^"]+)"/g)].map((m) => m[1])
}

describe('an "i" on every layer row (PLAN-7 §5.5)', () => {
  it('Command fire Layers drawer: one per wildfire layer and per official source, each with a card', () => {
    ssrState(useWorkspace, { preset: 'command', hazard: 'fire', panels: { ...DEFAULT_PANELS, layers: true } })
    ssrState(useStore, { incidentId: 'fixture-fire' } as never)
    const h = html(createElement(LayersPanel))
    const rows = (h.match(/class="mw-check-row"/g) ?? []).length
    const info = infoOf(h)
    expect(rows).toBeGreaterThanOrEqual(9)
    // every checkbox row except the Display switch has its "i"
    expect(info.length).toBe(rows - 1)
    expect(info).toEqual(['observed', 'perimeters', 'detections', 'forecast', 'events', 'selection', 'evacuation', 'cameras', 'recentImagery'])
    for (const k of info) expect(isLayerInfoKey(k)).toBe(true)
    // the "i" sits outside the <label> (a click on it never toggles the layer)
    expect(h).not.toMatch(/<label class="mw-check-row">(?:(?!<\/label>).)*li-btn/s)
    // the row's glossary word is a dotted tip, not a link, inside the label
    expect(h).toContain('<span class="gl-term is-in-control"')
  })

  it('flood Layers drawers (Public and Command): one per flood layer and the evacuation zones', () => {
    ssrState(useWorkspace, { preset: 'command', hazard: 'flood', panels: { ...DEFAULT_PANELS, layers: true } })
    for (const variant of ['public', 'command'] as const) {
      const h = html(createElement(FloodLayersPanel, { variant }))
      const rows = (h.match(/class="mw-check-row"/g) ?? []).length
      const info = infoOf(h)
      expect(info.length, variant).toBe(rows - 1)
      expect(info).toContain('satellite')
      expect(info).toContain('evacuation')
      if (variant === 'command') expect(info).toContain('model')
      else expect(info).not.toContain('model')
      for (const k of info) expect(isLayerInfoKey(k)).toBe(true)
    }
  })

  it('Forensic fire and flood Layers tabs: one per row, at the end of its name column', () => {
    for (const el of [createElement(LayersTab), createElement(FloodLayersTab)]) {
      const h = html(el)
      const rows = (h.match(/class="lrow /g) ?? []).length
      const info = infoOf(h)
      expect(rows).toBeGreaterThan(8)
      expect(info.length).toBe(rows)
      for (const k of info) expect(isLayerInfoKey(k)).toBe(true)
      expect(h).toMatch(/<span class="lrow-name"><button type="button" class="lrow-label"[^>]*>.*?<\/button><button type="button" class="li-btn"/s)
    }
  })
})

// ------------------------------------------------------------------------------------------------ motion and phones
/** Node's fs without @types/node (tests run in Node; the app never imports this; ui/shell/ZoomDimmingSwitch.test.ts). */
interface FsLike {
  readFileSync(p: URL, enc: string): string
}
const fs = (await import(/* @vite-ignore */ `node:${'fs'}`)) as FsLike

describe('reduced motion and phones (styles/layerinfo.css)', () => {
  const css = fs.readFileSync(new URL('../../styles/layerinfo.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\s+/g, ' ')
  it('the sheet and its backdrop move only when the reader has not asked for less motion', () => {
    expect(css).toMatch(/\.popover\.li-sheet \{[^}]*animation: none;/)
    const moving = [...css.matchAll(/animation: li-[a-z-]+/g)].map((m) => m.index ?? 0)
    const block = css.indexOf('@media (prefers-reduced-motion: no-preference)')
    expect(block).toBeGreaterThan(0)
    expect(moving.length).toBeGreaterThan(0)
    for (const at of moving) expect(at).toBeGreaterThan(block)
  })

  it('phones: a 44 px close target in the sheet, a bigger "i" on touch screens, never green', () => {
    expect(css).toMatch(/\.li-sheet \.li-close \{ width: 44px; height: 44px;/)
    expect(css).toMatch(/@media \(pointer: coarse\) \{ \.li-btn \{ width: 32px; height: 32px;/)
    expect(css).not.toMatch(/green|--ok\b|#8fd3a8/i)
  })
})
