// The words of the weather-model section (PLAN-7 §6.2, verbatim) and the wording rules: model output named
// experimental, zero and "no alert" never an all-clear, neutral words about the AI model, no "safe" or "low risk".
import { describe, expect, it } from 'vitest'
import * as copy from './modelCopy'

const strings = (): string[] => {
  const out: string[] = []
  for (const v of Object.values(copy)) {
    if (typeof v === 'string') out.push(v)
    else if (v && typeof v === 'object') out.push(...Object.values(v).filter((x): x is string => typeof x === 'string'))
  }
  out.push(
    copy.thresholdsLine('4 AM, 10 AM, 4 PM and 10 PM PST'),
    copy.dayDisagree('Friday, Dec 11', ['wind', 'rh'], 'wind', '21 mph', '14 mph'),
    copy.dayClose('Sunday, Dec 13'),
    copy.dayIncomplete('Thursday, Dec 10'),
    copy.modelUnavailable('ECMWF 51'),
    copy.outlookCell(11, 31),
    copy.outlookZero(51),
    copy.ffwiLine('40'),
  )
  return out
}

describe('modelCopy', () => {
  it('keeps the plan wording verbatim', () => {
    expect(copy.COMPARE_TITLE).toBe('Do the weather models agree?')
    expect(copy.COMPARE_TAG_LINE).toBe('Includes ECMWF AIFS, in testing: not yet scored')
    expect(copy.AI_GROUP_HEADER).toBe('AI model · In testing: not yet scored')
    expect(copy.OUTLOOK_SWITCH).toBe('Show ECMWF AIFS (In testing: not yet scored)')
    expect(copy.OUTLOOK_SWITCH_TIP).toBe("Adds the AI weather model's row. Another model, experimental.")
    expect(copy.OUTLOOK_LEGEND_AIFS).toBe('ECMWF AIFS computes every 6 hours, so it can miss a short dry, windy spell between its steps.')
    expect(copy.dayDisagree('Friday, Dec 11', ['wind', 'rh'], 'wind', '21 mph', '14 mph')).toBe(
      'Friday, Dec 11: the models disagree on wind and humidity. Middle wind: AI model 21 mph, physics-based models 14 mph. Treat this day as uncertain.',
    )
    expect(copy.outlookZero(51)).toBe('0 of 51 runs. Not an all-clear: these models smooth out local winds and dryness.')
    expect(copy.joinAnd(['a', 'b', 'c'])).toBe('a, b and c')
  })
  it('names model output as experimental and never as official', () => {
    expect(copy.COMPARE_SUBTITLE).toMatch(/Experimental model output/)
    expect(copy.COMPARE_SUBTITLE).toMatch(/Not an official forecast/)
    expect(copy.OUTLOOK_TITLE).toMatch(/\(experimental\)/)
    expect(copy.OUTLOOK_SUBTITLE).toMatch(/Model output, not an NWS forecast/)
  })
  it('never calls zero or no alert an all-clear', () => {
    expect(copy.OFFICIAL_NONE).toMatch(/That is not an all-clear/)
    expect(copy.OUTLOOK_ZERO_NOTE).toMatch(/^Not an all-clear/)
  })
  it('uses none of the forbidden words', () => {
    const all = strings().join('\n')
    for (const bad of [/\bsafe\b/i, /low risk/i, /\bbetter\b/i, /smarter/i, /advanced/i, /cutting-edge/i, /more accurate/i, /FireTrace/i, /Google/i, /evacuat/i])
      expect(all).not.toMatch(bad)
  })
})
