// models/registry.ts (brief 7, PLAN-7 §7.7 M1): the tag of a model in testing and of a run in testing (an AIFS run, or
// a run whose first hours used RRFS: critique F3), with the run list's tips.
import { describe, expect, it } from 'vitest'
import { modelStatusTag, runStatusTag, tagReason } from './registry'
import { RRFS_RUN_TIP, TAG_TEXT, TAG_TIP } from './status'

describe('modelStatusTag', () => {
  it('tags the models whose registry status is shadow, and a recorded status wins', () => {
    expect(modelStatusTag('ecmwf_aifs025')).toEqual({ text: TAG_TEXT, tip: TAG_TIP })
    expect(modelStatusTag('rrfs_conus')).toEqual({ text: TAG_TEXT, tip: TAG_TIP })
    for (const id of ['hrrr', 'gfs_seamless', 'gfs025', 'ecmwf_ifs025', 'perturbed', 'none', 'unknown', null, undefined]) expect(modelStatusTag(id)).toBeNull()
    expect(modelStatusTag('gfs025', 'shadow')).toEqual({ text: TAG_TEXT, tip: TAG_TIP })
    expect(modelStatusTag('ecmwf_aifs025', 'shown')).toBeNull()
  })
})

describe('runStatusTag', () => {
  it('tags an AIFS run with the model tip and an RRFS-anchored run with the RRFS tip', () => {
    expect(runStatusTag({ ensemble: 'ecmwf_aifs025', anchor: 'hrrr' })).toEqual({ text: TAG_TEXT, tip: TAG_TIP })
    expect(runStatusTag({ ensemble: 'ecmwf_aifs025' })).toEqual({ text: TAG_TEXT, tip: TAG_TIP })
    expect(runStatusTag({ ensemble: 'gfs025', anchor: 'rrfs_conus' })).toEqual({ text: TAG_TEXT, tip: RRFS_RUN_TIP })
    expect(runStatusTag({ ensemble: 'gfs025', anchor: 'hrrr' })).toBeNull()
    expect(runStatusTag({ ensemble: 'ecmwf_ifs025', anchor: 'gfs_seamless' })).toBeNull()
    expect(runStatusTag({ ensemble: 'perturbed' })).toBeNull()
  })

  it('drops the closing tag words from a reason shown next to the tag', () => {
    expect(tagReason({ text: TAG_TEXT, tip: RRFS_RUN_TIP })).toBe("This run's first hours used NOAA RRFS because HRRR had no data.")
    expect(tagReason({ text: TAG_TEXT, tip: TAG_TIP })).toBe(TAG_TIP)
  })
})
