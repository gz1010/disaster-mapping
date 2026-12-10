// The glossary page, the dotted term and the menu item (brief 7, PLAN-7 §6.5, §5.5 Public guard; critique F4):
//   - the page lists every word of the view in sections, with its count; the NWS quotes sit in data-verbatim with the
//     link and day; definitions link to other words, never to themselves;
//   - under preset=public: the page, its search and its count leave out the six model-only words, withTerms() and
//     <Term> leave them plain, and ?page=glossary&term=aifs opens the page at its top with nothing marked;
//   - a dotted term is a link to ?page=glossary&term=<id> with the first sentence as its tooltip; inside official
//     words (data-verbatim) withTerms is never called, and stripVerbatim() shows nothing of ours there.
import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import { usePage } from '../../state/page'
import { useWorkspace } from '../../state/workspace'
import { GlossaryItem } from '../menu/GlossaryItem'
import { stripVerbatim } from '../shell/floodCopy'
import { restoreSsrState, ssrState } from '../ssr.testutil'
import { MENU_LABEL, MENU_SUB, noMatch, wordCount } from './glossaryCopy'
import GlossaryPage from './GlossaryPage'
import { glossaryListing, glossaryTarget, jumpToSection, sectionAnchorId } from './glossaryPageModel'
import { GLOSSARY_GROUPS } from './glossaryTerms'
import { glossaryViewOf } from './glossaryView'
import { Term } from './Term'
import { withTerms } from './withTerms'

const html = (el: ReactElement) => renderToStaticMarkup(el)
const text = (h: string) => h.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/\s+/g, ' ')
const MODEL_ONLY = ['physics-model', 'ai-weather-model', 'ecmwf', 'aifs', 'model-disagreement', 'in-testing']

function view(preset: 'public' | 'command', workspace: 'map' | 'forensic' = 'map') {
  ssrState(useWorkspace, { workspace, preset } as never)
}

afterEach(() => restoreSsrState())

describe('glossaryViewOf', () => {
  it('Forensic, else the map preset', () => {
    expect(glossaryViewOf('forensic', 'public')).toBe('forensic')
    expect(glossaryViewOf('map', 'public')).toBe('public')
    expect(glossaryViewOf('map', 'command')).toBe('command')
  })
})

describe('glossaryListing and glossaryTarget (pure)', () => {
  it('Command lists all 65 words in the plan’s seven sections; Public lists 59', () => {
    const c = glossaryListing('command', '')
    expect(c.total).toBe(65)
    expect(c.shown).toBe(65)
    expect(c.searching).toBe(false)
    expect(c.sections.map((s) => s.id)).toEqual(GLOSSARY_GROUPS.map((g) => g.id))
    const p = glossaryListing('public', '')
    expect(p.total).toBe(59)
    expect(p.sections.flatMap((s) => s.terms.map((t) => t.id))).not.toContain('aifs')
  })

  it('a search keeps only the sections with a match; the count says "n of N words"', () => {
    const l = glossaryListing('public', 'crest')
    expect(l.searching).toBe(true)
    expect(l.sections.map((s) => s.id)).toEqual(['flood'])
    expect(wordCount(l.shown, l.total, l.searching)).toBe('1 of 59 words')
    expect(wordCount(65, 65, false)).toBe('65 words')
    expect(glossaryListing('public', 'aifs').shown).toBe(0)
    expect(glossaryListing('command', 'aifs').shown).toBe(2)
    expect(glossaryListing('command', '   ').searching).toBe(false)
  })

  it('?term=: a listed word is the target; an unknown or hidden one is none (F4)', () => {
    expect(glossaryTarget('perimeter', 'public')?.id).toBe('perimeter')
    expect(glossaryTarget(' Perimeter ', 'public')?.id).toBe('perimeter')
    expect(glossaryTarget('aifs', 'command')?.id).toBe('aifs')
    expect(glossaryTarget('aifs', 'public')).toBeNull()
    expect(glossaryTarget('no-such-word', 'command')).toBeNull()
    expect(glossaryTarget(undefined, 'command')).toBeNull()
  })
})

describe('the page', () => {
  it('Command: title, subtitle, search, count, every word, the two fixed lines', () => {
    view('command')
    const h = html(createElement(GlossaryPage))
    const t = text(h)
    expect(t).toContain('Words explained')
    expect(t).toContain('Plain meanings of the words this map uses. Official terms link to the agency that defines them.')
    expect(t).toContain('Find a word')
    expect(t).toContain('65 words')
    expect(h.match(/class="gl-entry[^"]*"/g)).toHaveLength(65)
    for (const g of GLOSSARY_GROUPS) expect(t).toContain(g.title)
    expect(t).toContain('AIFS')
    expect(t).toContain('Not an all-clear. Follow local officials.')
    expect(t).toMatch(/Research prototype/)
  })

  it('Public (preset=public): none of the six model-only words, in the list or the count (D17, F4)', () => {
    view('public')
    const h = html(createElement(GlossaryPage))
    expect(text(h)).toContain('59 words')
    expect(h.match(/class="gl-entry[^"]*"/g)).toHaveLength(59)
    for (const id of MODEL_ONLY) {
      expect(h).not.toContain(`id="gl-term-${id}"`)
      expect(h).not.toContain(`term=${id}`)
    }
    expect(text(h)).not.toMatch(/\bAIFS\b|\(AI\)|AI weather model|In testing|not yet scored|Model disagreement/i)
  })

  it('Public: ?page=glossary&term=aifs opens the page at its top with nothing marked (F4)', () => {
    view('public')
    ssrState(usePage, { page: 'glossary', params: { term: 'aifs' }, pushed: false })
    const h = html(createElement(GlossaryPage))
    expect(h).not.toContain('is-target')
    expect(h).not.toContain('gl-term-aifs')
  })

  it('?term=perimeter marks that word', () => {
    view('command')
    ssrState(usePage, { page: 'glossary', params: { term: 'perimeter' }, pushed: false })
    const h = html(createElement(GlossaryPage))
    expect(h.match(/is-target/g)).toHaveLength(1)
    expect(h).toMatch(/class="gl-entry is-target" id="gl-term-perimeter"/)
  })

  it('Forensic lists every word too', () => {
    view('public', 'forensic')
    expect(text(html(createElement(GlossaryPage)))).toContain('65 words')
  })

  it('the NWS quotes are word for word in data-verbatim, with the issuer, the day and the link, then the plain line', () => {
    view('public')
    const h = html(createElement(GlossaryPage))
    const red = h.slice(h.indexOf('id="gl-term-red-flag-warning"'), h.indexOf('id="gl-term-fire-weather-watch"'))
    expect(red).toMatch(/<blockquote data-verbatim="" cite="https:\/\/forecast\.weather\.gov\/glossary\.php\?word=red\+flag\+warning">“A term used by fire-weather forecasters/)
    expect(text(red)).toContain("NWS's own words, copied Dec 10, 2026.")
    expect(red).toContain('href="https://forecast.weather.gov/glossary.php?word=red+flag+warning"')
    expect(text(red)).toContain('Official definition: NWS')
    expect(red.indexOf('blockquote')).toBeLessThan(red.indexOf('In plain words'))
    // nothing of ours inside the quote: no dotted term in it
    const quote = red.slice(red.indexOf('<blockquote'), red.indexOf('</blockquote>'))
    expect(quote).not.toContain('gl-term')
    expect(stripVerbatim(red)).not.toContain('A term used by fire-weather forecasters')
  })

  it('definitions link to other words, never to themselves; official links open in a new tab', () => {
    view('command')
    const h = html(createElement(GlossaryPage))
    const entry = (id: string) => {
      const a = h.indexOf(`id="gl-term-${id}"`)
      return h.slice(a, h.indexOf('</article>', a))
    }
    const obs = entry('observed-fire')
    expect(obs).toContain('data-term="heat-detection"')
    expect(obs).toContain('data-term="perimeter"')
    expect(obs).not.toContain('data-term="observed-fire"')
    const gust = entry('gust')
    expect(gust).toMatch(/<a class="gl-official" href="https:\/\/forecast\.weather\.gov\/glossary\.php\?word=gust" target="_blank" rel="noreferrer noopener"/)
  })

  it('the no-match line', () => {
    expect(noMatch(' zzz ')).toBe('No word matches “zzz”.')
  })

  it('a section button scrolls to its heading and moves focus there, so Tab goes on into its words (review R8)', () => {
    view('command')
    const h = html(createElement(GlossaryPage))
    // every section heading can take focus from code (not from Tab)
    const heads = [...h.matchAll(/<h2 class="gl-section-title" id="([^"]+)" tabindex="-1">/g)].map((m) => m[1])
    expect(heads).toEqual(GLOSSARY_GROUPS.map((g) => sectionAnchorId(g.id)))
    // jumpToSection: scroll (smooth unless the reader asked for less motion), then focus without a second scroll
    const calls: string[] = []
    const heading = {
      scrollIntoView: (o: ScrollIntoViewOptions) => void calls.push(`scroll ${o.block} ${o.behavior}`),
      focus: (o?: FocusOptions) => void calls.push(`focus ${o?.preventScroll}`),
    }
    const doc = { getElementById: (id: string) => (id === sectionAnchorId('flood') ? heading : null) } as unknown as Pick<Document, 'getElementById'>
    expect(jumpToSection(doc, sectionAnchorId('flood'), true)).toBe(true)
    expect(jumpToSection(doc, sectionAnchorId('flood'), false)).toBe(true)
    expect(calls).toEqual(['scroll start smooth', 'focus true', 'scroll start auto', 'focus true'])
    expect(jumpToSection(doc, 'gl-group-none', true)).toBe(false)
    expect(calls).toHaveLength(4)
  })
})

describe('dotted terms', () => {
  it('<Term> is a link to the glossary at its word, with the first sentence as its tooltip', () => {
    view('command')
    const h = html(createElement(Term, { id: 'heat-detection' }, 'Heat detections'))
    expect(h).toBe(
      '<a class="gl-term" href="?page=glossary&amp;term=heat-detection" data-tip="A spot where a satellite saw unusual heat." data-term="heat-detection">Heat detections</a>',
    )
  })

  it("as a control's own name it is a dotted span with the tooltip, not a link (the click stays the row's)", () => {
    view('command')
    const h = html(createElement(Term, { id: 'fuels', inControl: true }, 'Fuels'))
    expect(h).toMatch(/^<span class="gl-term is-in-control" data-tip="[^"]+" data-term="fuels">Fuels<\/span>$/)
  })

  it('an unknown id, or a model-only word in Public, is plain text', () => {
    view('public')
    expect(html(createElement(Term, { id: 'aifs' }, 'AIFS'))).toBe('AIFS')
    expect(html(createElement(Term, { id: 'nope' }, 'word'))).toBe('word')
    view('command')
    expect(html(createElement(Term, { id: 'aifs' }, 'AIFS'))).toContain('data-term="aifs"')
  })

  it('withTerms: the first occurrence of each word; model-only words stay plain in Public', () => {
    view('public')
    const s = 'ECMWF AIFS and GFS ensemble runs; the ensemble'
    const pub = html(createElement('p', null, withTerms(s)))
    expect(pub.match(/class="gl-term"/g)).toHaveLength(2)
    expect(pub).toContain('data-term="gfs"')
    expect(pub).toContain('data-term="ensemble"')
    expect(pub).not.toContain('data-term="aifs"')
    expect(text(pub).trim()).toBe(s)
    view('command')
    const cmd = html(createElement('p', null, withTerms(s)))
    expect(cmd).toContain('data-term="aifs"')
    expect(cmd).toContain('data-term="ecmwf"')
    expect(withTerms('')).toBe('')
  })
})

describe('the menu item', () => {
  it('is a real menu control with the plan’s words', () => {
    const h = html(createElement(GlossaryItem, { onDone: () => undefined }))
    expect(h).toMatch(/^<button type="button" class="app-menu-item" data-menu-item="glossary">/)
    expect(text(h)).toContain(MENU_LABEL)
    expect(text(h)).toContain(MENU_SUB)
    expect(MENU_LABEL).toBe('Words explained (glossary)')
    expect(MENU_SUB).toBe('About 60 words, from perimeter to ensemble')
  })
})
