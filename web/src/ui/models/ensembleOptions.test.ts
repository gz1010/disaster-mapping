// The Forensic ensemble choice (brief 7, PLAN-7 §6.2, §7.7 M1, D14): options from the one web model table, AIFS on a
// row of its own with the tag, the member counts from the table, the past-fire tip, and Auto never picking a model in
// testing.
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { TAG_TEXT } from '../../models/status'
import { EnsembleChoice } from './EnsembleChoice'
import { AUTO_LIVE, AUTO_PAST, ensembleMembers, ensembleOptions, resolveEnsemble } from './ensembleOptions'

const decode = (h: string) => h.replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')

describe('ensembleOptions', () => {
  it('lists Auto, GFS 31, ECMWF 51, Perturbed and None first, then ECMWF AIFS 51 (AI) with the tag', () => {
    const { main, testing } = ensembleOptions(true)
    expect(main.map((o) => o.label)).toEqual(['Auto', 'GFS 31', 'ECMWF 51', 'Perturbed', 'None'])
    expect(main.every((o) => o.tag == null && !o.disabled)).toBe(true)
    expect(testing.map((o) => [o.value, o.label, o.tag?.text])).toEqual([['ecmwf_aifs025', 'ECMWF AIFS 51 (AI)', TAG_TEXT]])
    expect(testing[0].tip).toBe(
      "Another model, experimental. ECMWF's AI weather model: 51 runs, boxes of about 25 km, 6-hourly steps filled in to hourly. In testing: not yet scored.",
    )
    expect(main.find((o) => o.value === 'gfs025')?.tip).toBe('GFS 0.25° ensemble, 31 members')
    expect(main.find((o) => o.value === 'auto')?.tip).toBe('Live: GFS 0.25° ensemble (31 members)')
  })

  it('a past fire: the weather-model ensembles are disabled with the 90-day tip', () => {
    const { main, testing } = ensembleOptions(false)
    for (const o of [...main, ...testing].filter((o) => ['gfs025', 'ecmwf_ifs025', 'ecmwf_aifs025'].includes(o.value))) {
      expect(o.disabled).toBe(true)
      expect(o.tip).toBe('Open-Meteo ensembles cover only the last ~90 days')
    }
    expect(main.find((o) => o.value === 'auto')?.tip).toBe('Historical: perturbed HRRR (31 members)')
  })

  it('resolves Auto to the default ensembles (never a model in testing) and counts members from the table', () => {
    expect(resolveEnsemble('auto', true)).toBe(AUTO_LIVE)
    expect(resolveEnsemble('auto', false)).toBe(AUTO_PAST)
    expect(AUTO_LIVE).toBe('gfs025')
    expect(resolveEnsemble('ecmwf_aifs025', true)).toBe('ecmwf_aifs025')
    expect([ensembleMembers('gfs025'), ensembleMembers('ecmwf_ifs025'), ensembleMembers('ecmwf_aifs025'), ensembleMembers('perturbed'), ensembleMembers('none')]).toEqual([31, 51, 51, 31, 1])
  })
})

describe('EnsembleChoice', () => {
  it('renders one radio group with the AIFS option and its tag on its own row', () => {
    const html = decode(renderToStaticMarkup(createElement(EnsembleChoice, { value: 'ecmwf_aifs025', live: true, onChange: () => {} })))
    expect((html.match(/role="radiogroup"/g) ?? []).length).toBe(1)
    expect((html.match(/role="radio"/g) ?? []).length).toBe(6)
    expect(html).toMatch(/class="seg seg-sm seg-fill mdl-ens-row">.*ECMWF AIFS 51 \(AI\).*In testing: not yet scored/)
    expect(html).toMatch(/aria-checked="true"[^>]*><span class="mdl-ens-label">ECMWF AIFS 51 \(AI\)/)
  })
})
