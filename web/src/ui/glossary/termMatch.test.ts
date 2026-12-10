// Finding glossary words in a sentence (brief 7, PLAN-7 §6.5; ui/glossary/termMatch.ts): once each, longest first,
// whole words only, and never a term hidden in the view (D17).
import { describe, expect, it } from 'vitest'
import { matchTerms, termIdOfWord, type TermPiece } from './termMatch'

const ids = (pieces: TermPiece[]) => pieces.filter((p) => typeof p !== 'string').map((p) => (p as { id: string }).id)
const join = (pieces: TermPiece[]) => pieces.map((p) => (typeof p === 'string' ? p : p.text)).join('')

describe('matchTerms', () => {
  it('cuts a sentence into text and terms, keeping every character', () => {
    const text = 'Burned area reconstructed from satellite heat detections and perimeters, up to the timeline time'
    const p = matchTerms(text, { view: 'command' })
    expect(join(p)).toBe(text)
    expect(ids(p)).toEqual(['heat-detection', 'perimeter'])
    expect(p).toContainEqual({ id: 'heat-detection', text: 'satellite heat detections' })
  })

  it('marks each term once (its first occurrence), also across calls that share `used`', () => {
    expect(ids(matchTerms('Perimeter and perimeters', { view: 'public' }))).toEqual(['perimeter'])
    const used = new Set<string>()
    expect(ids(matchTerms('Mapped perimeters', { view: 'public', used }))).toEqual(['perimeter'])
    expect(ids(matchTerms('Latest perimeter', { view: 'public', used }))).toEqual([])
  })

  it('whole words only: "officials" is not "official", "gfs025" is not GFS, "contours" is not a term', () => {
    expect(ids(matchTerms('Follow local officials', { view: 'public' }))).toEqual([])
    expect(ids(matchTerms('ensemble gfs025', { view: 'public' }))).toEqual(['ensemble'])
    expect(ids(matchTerms('Official, from GFS', { view: 'public' }))).toEqual(['official', 'gfs'])
  })

  it('longer words win: "dead fuel moisture" before "fuel", "river gauges" before "gauges"', () => {
    expect(matchTerms('dead fuel moisture', { view: 'public' })).toEqual([{ id: 'dead-fuel-moisture', text: 'dead fuel moisture' }])
    expect(ids(matchTerms('River gauges (NWS)', { view: 'public' }))).toEqual(['river-gauge'])
  })

  it('leaves the six model-only terms plain in Public (D17)', () => {
    const text = 'ECMWF AIFS, an AI weather model, in testing; model disagreement between physics-based models'
    expect(ids(matchTerms(text, { view: 'public' }))).toEqual([])
    expect(ids(matchTerms(text, { view: 'command' }))).toEqual(['ecmwf', 'aifs', 'ai-weather-model', 'in-testing', 'model-disagreement', 'physics-model'])
  })

  it('excluded ids stay plain (a definition does not link to itself)', () => {
    expect(ids(matchTerms('Perimeter of the fire, with fuels', { view: 'public', exclude: ['perimeter'] }))).toEqual(['fuels'])
  })

  it('termIdOfWord ignores case', () => {
    expect(termIdOfWord('HRRR')).toBe('hrrr')
    expect(termIdOfWord('Red Flag Warnings')).toBe('red-flag-warning')
    expect(termIdOfWord('nothing')).toBeNull()
  })
})
