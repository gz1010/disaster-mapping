// The glossary's words (brief 7, PLAN-7 §6.5; critique F4 and F17): 65 terms in plan order, the six model-only terms,
// the README rows word for word, the NWS quotes with their links, the state note on the evacuation terms, the flood-only
// NWS product, the links that were checked, the search and the tooltips.
import { describe, expect, it } from 'vitest'
import {
  ALL_VIEWS,
  firstSentence,
  GLOSSARY_GROUPS,
  GLOSSARY_TERMS,
  glossaryTerm,
  MODEL_ONLY_VIEWS,
  NWCG_LINK_CHECKED,
  NWS_FIRE_WEATHER_WATCH_QUOTE,
  NWS_RED_FLAG_QUOTE,
  officialLinkText,
  searchTerms,
  termInView,
  termsForView,
  termTip,
  visibleTerm,
} from './glossaryTerms'
import README from '../../../../README.md?raw'

/** PLAN-7 §6.5, in its order. */
const PLAN_IDS = [
  'perimeter', 'heat-detection', 'fuels', 'spread-model', 'ensemble', 'model-run', 'runs-reached', 'arrival-time', 'hindcast', 'observed-fire',
  'modeled-area', 'rate-of-spread', 'flame-length', 'crown-fire', 'spotting', 'containment', 'ignition', 'isochrone', 'burn-scar',
  'dead-fuel-moisture', 'live-fuel-moisture', 'ffwi', 'red-flag-warning', 'fire-weather-watch', 'evacuation-order', 'evacuation-warning',
  'official', 'measured', 'estimate', 'model-output', 'data-age', 'weather-model', 'physics-model', 'ai-weather-model', 'grid-box', 'anchoring',
  'hrrr', 'rrfs', 'gfs', 'ecmwf', 'aifs', 'relative-humidity', 'gust', 'model-disagreement', 'in-testing', 'forecast-record', 'scorecard',
  'back-test', 'tuned-here', 'growth-overlap', 'too-few', 'model-card', 'nws-product', 'river-gauge', 'river-forecast', 'hydrograph',
  'satellite-water', 'satellite-pass', 'national-water-model', 'floodplain', 'estimated-depth', 'height-above-river', 'height-boost',
  'terrain-3d', 'basemap',
]

/** D17 / critique F4: the six model-only terms. */
const MODEL_ONLY = ['physics-model', 'ai-weather-model', 'ecmwf', 'aifs', 'model-disagreement', 'in-testing']

/** The README's "A few words explained" rows reused verbatim (R in PLAN-7 §6.5): README word → term id. */
const README_ROWS: Record<string, string> = {
  Perimeter: 'perimeter',
  'Satellite heat detection': 'heat-detection',
  Fuels: 'fuels',
  'Spread model, ensemble': 'ensemble',
  Hindcast: 'hindcast',
  'River gauge, stage, flood stage': 'river-gauge',
  'River forecast, crest': 'river-forecast',
  Hydrograph: 'hydrograph',
  'Water seen by satellite': 'satellite-water',
  'Satellite pass': 'satellite-pass',
  'Height boost': 'height-boost',
  'Estimated depth': 'estimated-depth',
  'Height above the river': 'height-above-river',
  Floodplain: 'floodplain',
  'Terrain, 3D': 'terrain-3d',
  Basemap: 'basemap',
}

function readmeRows(): Map<string, string> {
  const md = README
  const start = md.indexOf('## A few words explained')
  const end = md.indexOf('\n## ', start + 5)
  const rows = new Map<string, string>()
  for (const line of md.slice(start, end).split('\n')) {
    const m = /^\| \*\*(.+?)\*\* \| (.+) \|$/.exec(line)
    if (m) rows.set(m[1], m[2].replace(/\*\*?/g, ''))
  }
  return rows
}

describe('the 65 terms (PLAN-7 §6.5)', () => {
  it('are the plan’s terms, in its order, with unique ids', () => {
    expect(GLOSSARY_TERMS.map((t) => t.id)).toEqual(PLAN_IDS)
    expect(new Set(GLOSSARY_TERMS.map((t) => t.id)).size).toBe(65)
  })

  it('each has a name, a definition, a known section and lower-case match words', () => {
    const groups = new Set(GLOSSARY_GROUPS.map((g) => g.id))
    for (const t of GLOSSARY_TERMS) {
      expect(t.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/)
      expect(t.name.length).toBeGreaterThan(1)
      expect(t.definition.trim()).toBe(t.definition)
      expect(t.definition).toMatch(/[.)]$/)
      expect(groups.has(t.group)).toBe(true)
      expect(t.match.length).toBeGreaterThan(0)
      for (const w of t.match) expect(w).toBe(w.toLowerCase())
    }
  })

  it('a match word stands for one term only', () => {
    const seen = new Map<string, string>()
    for (const t of GLOSSARY_TERMS)
      for (const w of t.match) {
        expect(seen.get(w) ?? t.id, `"${w}" is a match word of ${seen.get(w)} and ${t.id}`).toBe(t.id)
        seen.set(w, t.id)
      }
  })

  it('the plan’s definitions that are not README rows, word for word (a sample)', () => {
    expect(glossaryTerm('runs-reached')?.definition).toBe(
      'How many of the model runs had the fire reach a spot by a given time, for example 9 of 31. It describes the model, not a certainty, and 0 is not an all-clear.',
    )
    expect(glossaryTerm('modeled-area')?.definition).toBe(
      'The square around the fire where the app has terrain and fuels and runs the model. Outside it nothing is known: unknown, not low.',
    )
    expect(glossaryTerm('ai-weather-model')?.definition).toBe(
      'A weather model trained on decades of past weather instead of solving the equations step by step. Another model, experimental here.',
    )
    expect(glossaryTerm('rrfs')?.definition).toBe("NOAA's Rapid Refresh Forecast System, a newer 3 km weather model in service since November 2026.")
    expect(glossaryTerm('model-output')?.definition).toBe('Something a computer model calculated. Experimental here, never advice on when to leave.')
  })
})

describe('views (D17, critique F4)', () => {
  it('exactly six terms are model-only; every other term is in all three views', () => {
    expect(GLOSSARY_TERMS.filter((t) => t.views.length === 2).map((t) => t.id)).toEqual(MODEL_ONLY)
    for (const t of GLOSSARY_TERMS) expect(t.views).toEqual(MODEL_ONLY.includes(t.id) ? MODEL_ONLY_VIEWS : ALL_VIEWS)
  })

  it('Public lists 59 terms and none of the model-only ones; Command and Forensic list all 65', () => {
    expect(termsForView('public')).toHaveLength(59)
    expect(termsForView('command')).toHaveLength(65)
    expect(termsForView('forensic')).toHaveLength(65)
    for (const id of MODEL_ONLY) {
      expect(visibleTerm(id, 'public')).toBeNull()
      expect(visibleTerm(id, 'command')?.id).toBe(id)
      expect(termInView(glossaryTerm(id)!, 'forensic')).toBe(true)
    }
  })

  it('no Public term names the AI model, its maker or the testing tag', () => {
    for (const t of termsForView('public')) {
      const words = [t.name, t.definition, t.tip ?? '', ...t.match].join(' ')
      expect(words, t.id).not.toMatch(/\bAIFS\b|\(AI\)|\bAI\b|In testing|not yet scored/i)
    }
  })
})

describe('README rows, word for word (R)', () => {
  const rows = readmeRows()

  it('reads the 17 rows of the README table', () => {
    expect(rows.size).toBe(17)
  })

  it.each(Object.entries(README_ROWS))('%s', (word, id) => {
    expect(rows.get(word)).toBeDefined()
    expect(glossaryTerm(id)?.definition).toBe(rows.get(word))
  })

  it('the NWS product row says it is about floods (F17: only its first words change)', () => {
    const readme = rows.get('NWS product')!
    const t = glossaryTerm('nws-product')!
    expect(readme.startsWith('A message from the National Weather Service:')).toBe(true)
    expect(t.definition).toBe(readme.replace('A message from the National Weather Service:', 'A flood message from the National Weather Service:'))
    expect(t.name).toBe('NWS flood product')
  })
})

describe('official words (critique F17)', () => {
  it('Red Flag Warning quotes the NWS glossary word for word, with its link and day, then the plain line', () => {
    const t = glossaryTerm('red-flag-warning')!
    expect(t.official).toMatchObject({ issuer: 'NWS', url: 'https://forecast.weather.gov/glossary.php?word=red+flag+warning', quotedOn: '2026-12-10' })
    expect(t.official?.quote).toBe(NWS_RED_FLAG_QUOTE)
    expect(NWS_RED_FLAG_QUOTE.startsWith('A term used by fire-weather forecasters to call attention to limited weather conditions')).toBe(true)
    expect(NWS_RED_FLAG_QUOTE).toContain('1) a sustained wind average 15 mph or greater\n2) relative humidity less than or equal to 25 percent and\n3) a temperature of greater than 75 degrees F.')
    expect(NWS_RED_FLAG_QUOTE.endsWith('A Fire Weather Watch may be issued prior to the Red Flag Warning.')).toBe(true)
    expect(t.definition).toBe('In plain words: weather that lets fires spread fast is happening or about to happen. Issued by your local NWS office.')
  })

  it('Fire Weather Watch quotes the NWS fire-weather page (the NWS glossary has no entry), then the plain line', () => {
    const t = glossaryTerm('fire-weather-watch')!
    expect(t.official).toMatchObject({ issuer: 'NWS', url: 'https://www.weather.gov/safety/wildfire-ww', quotedOn: '2026-12-10' })
    expect(t.official?.quote).toBe(NWS_FIRE_WEATHER_WATCH_QUOTE)
    expect(NWS_FIRE_WEATHER_WATCH_QUOTE).toBe(
      'A Watch alerts land managers and the public that upcoming weather conditions could result in extensive wildland fire occurrence or extreme fire behavior. A watch means critical fire weather conditions are possible but not imminent or occurring.',
    )
    expect(t.definition).toBe('In plain words: such weather may happen in the next days.')
    // the tooltip stands alone (the definition's "such weather" needs the quote before it)
    expect(termTip(t)).toBe('In plain words: weather that lets fires spread fast may happen in the next days.')
  })

  it('the evacuation terms say terms differ by state, with Oregon’s checked level names and the zone’s own words', () => {
    for (const id of ['evacuation-order', 'evacuation-warning']) {
      const t = glossaryTerm(id)!
      expect(t.definition).toContain('Terms differ by state')
      expect(t.definition).toMatch(/each zone's own words/)
      expect(t.official?.url).toBe('https://www.oregon.gov/oem/Documents/NR-052424-2024_Evacuation_Preparedness_Release_EN.pdf')
    }
    expect(glossaryTerm('evacuation-order')?.definition).toContain('Level 3 is "Go Now"')
    expect(glossaryTerm('evacuation-warning')?.definition).toContain('("Be Ready", "Be Set", "Go Now")')
  })

  it('every link is one that answered on 2026-12-10 (https, the NWS and Oregon OEM pages); a failed one is dropped', () => {
    const checked = new Set([
      'https://forecast.weather.gov/glossary.php',
      'https://forecast.weather.gov/glossary.php?word=red+flag+warning',
      'https://forecast.weather.gov/glossary.php?word=relative+humidity',
      'https://forecast.weather.gov/glossary.php?word=gust',
      'https://forecast.weather.gov/glossary.php?word=flood+stage',
      'https://forecast.weather.gov/glossary.php?word=crest',
      'https://www.weather.gov/safety/wildfire-ww',
      'https://www.oregon.gov/oem/Documents/NR-052424-2024_Evacuation_Preparedness_Release_EN.pdf',
    ])
    if (NWCG_LINK_CHECKED) checked.add('https://www.nwcg.gov/publications/pms205')
    const linked = GLOSSARY_TERMS.filter((t) => t.official).map((t) => t.official!.url)
    for (const url of linked) expect(checked.has(url), url).toBe(true)
    // the NWCG terms carry no link while NWCG's page does not answer (PLAN-7 §6.5)
    if (!NWCG_LINK_CHECKED) expect(GLOSSARY_TERMS.some((t) => t.official?.issuer === 'NWCG')).toBe(false)
  })

  it('link words: "Official definition: {issuer}", or the link’s own words', () => {
    expect(officialLinkText(glossaryTerm('gust')!.official!)).toBe('Official definition: NWS')
    expect(officialLinkText(glossaryTerm('evacuation-order')!.official!)).toBe("Oregon's three levels: Oregon OEM")
  })
})

describe('tooltips and search', () => {
  it('firstSentence: up to the first full stop followed by a new sentence', () => {
    expect(firstSentence('A gauge measures it (its stage, in feet). NWS sets levels.')).toBe('A gauge measures it (its stage, in feet).')
    expect(firstSentence('1 chain is 66 ft, about 20 m.')).toBe('1 chain is 66 ft, about 20 m.')
    expect(firstSentence('No full stop')).toBe('No full stop')
    expect(firstSentence('Terms differ by state: Oregon uses Levels 1 to 3, and Level 3 is "Go Now". The app shows it.')).toBe(
      'Terms differ by state: Oregon uses Levels 1 to 3, and Level 3 is "Go Now".',
    )
  })

  it('every term’s tip is one non-empty sentence of its own', () => {
    for (const t of GLOSSARY_TERMS) {
      const tip = termTip(t)
      expect(tip.length, t.id).toBeGreaterThan(8)
      expect(tip.length, t.id).toBeLessThanOrEqual(200)
    }
    expect(termTip(glossaryTerm('perimeter')!)).toBe(glossaryTerm('perimeter')!.definition)
    expect(termTip(glossaryTerm('heat-detection')!)).toBe('A spot where a satellite saw unusual heat.')
  })

  it('searchTerms: every word of the query in the name, meaning or match words; case and accents ignored', () => {
    const all = termsForView('command')
    expect(searchTerms(all, '').length).toBe(65)
    expect(searchTerms(all, 'HYDRO').map((t) => t.id)).toContain('hydrograph')
    expect(searchTerms(all, 'crest').map((t) => t.id)).toEqual(['river-forecast'])
    expect(searchTerms(all, 'flood stage').map((t) => t.id)).toContain('river-gauge')
    expect(searchTerms(all, 'zzz-nothing')).toEqual([])
    // the official quote is searched too
    expect(searchTerms(all, 'green-up').map((t) => t.id)).toEqual(['red-flag-warning'])
    expect(searchTerms(termsForView('public'), 'aifs')).toEqual([])
    expect(searchTerms(all, 'aifs').map((t) => t.id)).toEqual(['ecmwf', 'aifs'])
  })
})
