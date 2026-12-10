// Model status and the default run (brief 7, PLAN-7 §5.1b, D16; critique F1): the shadow ids, the tag, isShadowRun with
// an RRFS anchor, and defaultRunOf with an AIFS run newest, with only AIFS runs and with no ready run.
import { describe, expect, it } from 'vitest'
import { defaultRunOf, isShadowAnchor, isShadowEnsemble, isShadowRun, RRFS_RUN_TIP, SHADOW_ANCHORS, SHADOW_ENSEMBLES, TAG_TEXT, TAG_TIP } from './status'

const run = (run_id: string, ensemble: string, status = 'ready', anchor?: string | null) => ({ run_id, ensemble, status, issued_ms: 0, ...(anchor !== undefined ? { anchor } : {}) })

describe('shadow models (D2)', () => {
  it('names AIFS as the ensemble in testing and RRFS as the anchor in testing', () => {
    expect(SHADOW_ENSEMBLES).toEqual(['ecmwf_aifs025'])
    expect(SHADOW_ANCHORS).toEqual(['rrfs_conus'])
    expect(isShadowEnsemble('ecmwf_aifs025')).toBe(true)
    for (const k of ['gfs025', 'ecmwf_ifs025', 'perturbed', 'none', '', null, undefined]) expect(isShadowEnsemble(k)).toBe(false)
    expect(isShadowAnchor('rrfs_conus')).toBe(true)
    for (const a of ['hrrr', 'gfs_seamless', null, undefined]) expect(isShadowAnchor(a)).toBe(false)
  })

  it('a run is in testing by its ensemble or by its anchor', () => {
    expect(isShadowRun({ ensemble: 'ecmwf_aifs025' })).toBe(true)
    expect(isShadowRun({ ensemble: 'gfs025', anchor: 'rrfs_conus' })).toBe(true)
    expect(isShadowRun({ ensemble: 'gfs025', anchor: 'hrrr' })).toBe(false)
    expect(isShadowRun({ ensemble: 'gfs025' })).toBe(false)
    expect(isShadowRun({ ensemble: 'ecmwf_ifs025', anchor: null })).toBe(false)
  })

  it('keeps the exact tag (BRIEF-7) and plain, neutral tips', () => {
    expect(TAG_TEXT).toBe('In testing: not yet scored')
    expect(TAG_TIP).toBe("A new model's forecasts are saved and will be checked against what happened before it is used normally. Until then there is no score for it.")
    expect(RRFS_RUN_TIP).toBe("This run's first hours used NOAA RRFS because HRRR had no data. In testing: not yet scored.")
    for (const t of [TAG_TEXT, TAG_TIP, RRFS_RUN_TIP]) expect(t).not.toMatch(/\b(safe|low risk|better|smarter|advanced|more accurate|cutting-edge)\b/i)
  })
})

describe('defaultRunOf (D16): never a model in testing', () => {
  it('skips a newer AIFS run and opens the newest other ready run', () => {
    const list = [run('aifs-2', 'ecmwf_aifs025'), run('gfs-pending', 'gfs025', 'running'), run('gfs-1', 'gfs025'), run('ifs-0', 'ecmwf_ifs025')]
    expect(defaultRunOf(list)?.run_id).toBe('gfs-1')
  })

  it('keeps an RRFS-anchored run (the live loop\'s own run when HRRR has no data)', () => {
    const list = [run('rrfs-1', 'gfs025', 'ready', 'rrfs_conus'), run('gfs-0', 'gfs025', 'ready', 'hrrr')]
    expect(defaultRunOf(list)?.run_id).toBe('rrfs-1')
  })

  it('opens nothing when only AIFS runs exist, or no run is ready', () => {
    expect(defaultRunOf([run('aifs-1', 'ecmwf_aifs025'), run('aifs-0', 'ecmwf_aifs025')])).toBeNull()
    expect(defaultRunOf([run('gfs-1', 'gfs025', 'running'), run('gfs-0', 'gfs025', 'error')])).toBeNull()
    expect(defaultRunOf([])).toBeNull()
    expect(defaultRunOf(null)).toBeNull()
    expect(defaultRunOf(undefined)).toBeNull()
  })

  it('works with the contract type as it is today (structural: no anchor field yet)', () => {
    const list: { run_id: string; status: 'ready' | 'running' | 'error'; ensemble: 'gfs025' | 'ecmwf_ifs025' | 'perturbed' | 'none'; issued_ms: number }[] = [
      { run_id: 'p', status: 'ready', ensemble: 'perturbed', issued_ms: 1 },
    ]
    expect(defaultRunOf(list)?.run_id).toBe('p')
  })
})
