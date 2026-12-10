// The one web model table (brief 7, PLAN-7 §6.2, critique F9 and F10): it matches the registry example answer field for
// field (id, label, short, members, family, status), models/status.ts's shadow lists follow the same statuses, the
// names the old lists printed are unchanged, and weatherSourceName / ensemblePhrase read the table.
import { describe, expect, it } from 'vitest'
import weatherModels from '../api/__fixtures__/models/weather-models.json'
import type { EnsembleKind, WeatherModelsResponse } from '../api/types'
import { ensemblePhrase, weatherSourceName } from '../lib/plainLanguage'
import { ENSEMBLE_LABEL, ENSEMBLE_SHORT } from '../ui/options'
import { ENSEMBLE_MODELS, ENSEMBLE_PAST_TIP, FAMILY_LABEL, isModelEnsemble, MODEL_LABELS, modelLabel, sourceNameOfToken } from './labels'
import { SHADOW_ANCHORS, SHADOW_ENSEMBLES } from './status'

const registry = weatherModels as WeatherModelsResponse

describe('models/labels.ts against the registry example (F9)', () => {
  it('has one row per registry model, in registry order, with the same id, label, short, members, family, role and status', () => {
    expect(MODEL_LABELS.map((m) => m.id)).toEqual(registry.models.map((m) => m.id))
    for (const r of registry.models) {
      const m = modelLabel(r.id)
      expect(m, r.id).not.toBeNull()
      expect({ id: m!.id, label: m!.label, short: m!.short, members: m!.members, family: m!.family, role: m!.role, status: m!.status }).toEqual({
        id: r.id,
        label: r.label,
        short: r.short_label,
        members: r.members,
        family: r.family,
        role: r.role,
        status: r.status,
      })
    }
  })

  it('status.ts lists exactly the shadow ensembles and the shadow anchors of the registry', () => {
    const shadow = registry.models.filter((m) => m.status === 'shadow')
    expect([...SHADOW_ENSEMBLES].sort()).toEqual(shadow.filter((m) => m.role === 'ensemble').map((m) => m.id).sort())
    expect([...SHADOW_ANCHORS].sort()).toEqual(shadow.filter((m) => m.role === 'anchor').map((m) => m.id).sort())
  })

  it('the selectable registry models are the ensembles a run can be driven by, each with an option label, tip, label and phrase', () => {
    expect(ENSEMBLE_MODELS.map((m) => m.id)).toEqual(registry.models.filter((m) => m.selectable).map((m) => m.id))
    for (const m of ENSEMBLE_MODELS) {
      expect(m.optionLabel).toBe(m.label)
      expect(m.optionTip).toBeTruthy()
      expect(m.ensembleLabel).toBeTruthy()
      expect(m.phrase?.(m.members)).toMatch(new RegExp(`^${m.members} model runs`))
      expect(isModelEnsemble(m.id)).toBe(true)
    }
    for (const id of ['hrrr', 'rrfs_conus', 'gfs_seamless', 'perturbed', 'none', '', null, undefined]) expect(isModelEnsemble(id)).toBe(false)
    expect(ENSEMBLE_PAST_TIP).toBe('Open-Meteo ensembles cover only the last ~90 days')
  })

  it('every token is the registry id or a provider token, and names the model once', () => {
    const seen = new Set<string>()
    for (const m of MODEL_LABELS) {
      for (const t of m.tokens) {
        expect(seen.has(t), t).toBe(false)
        seen.add(t)
        expect(sourceNameOfToken(t)).toBe(m.sourceName)
      }
    }
    expect(sourceNameOfToken('icon_seamless')).toBeNull()
  })

  it('the AIFS row carries the plan wording (PLAN-7 §6.2)', () => {
    const a = modelLabel('ecmwf_aifs025')!
    expect(a.optionLabel).toBe('ECMWF AIFS 51 (AI)')
    expect(a.optionTip).toBe(
      "Another model, experimental. ECMWF's AI weather model: 51 runs, boxes of about 25 km, 6-hourly steps filled in to hourly. In testing: not yet scored.",
    )
    expect(a.ensembleLabel).toBe('ECMWF AIFS 0.25° ensemble (AI)')
    expect(a.sourceName).toBe('ECMWF AIFS (AI model)')
    expect(FAMILY_LABEL).toEqual({ physics: 'Physics-based models', ai: 'AI model' })
  })
})

describe('ui/options.ts reads the table', () => {
  it('keeps every label and short name the old lists had', () => {
    const label: Record<EnsembleKind, string> = {
      gfs025: 'GFS 0.25° ensemble',
      ecmwf_ifs025: 'ECMWF IFS 0.25° ensemble',
      ecmwf_aifs025: 'ECMWF AIFS 0.25° ensemble (AI)',
      perturbed: 'Perturbed HRRR',
      none: 'Deterministic',
    }
    const short: Record<EnsembleKind, string> = { gfs025: 'GFS', ecmwf_ifs025: 'ECMWF', ecmwf_aifs025: 'AIFS', perturbed: 'Perturbed', none: 'None' }
    expect(ENSEMBLE_LABEL).toEqual(label)
    expect(ENSEMBLE_SHORT).toEqual(short)
  })
})

describe('lib/plainLanguage.ts reads the table (F10)', () => {
  it('names RRFS and AIFS in weather sources', () => {
    expect(weatherSourceName('open-meteo:gfs_hrrr+ncep_rrfs_conus+gfs_seamless')).toBe('NOAA HRRR + NOAA RRFS + NOAA GFS weather model (via Open-Meteo)')
    expect(weatherSourceName('open-meteo:ncep_rrfs_conus+gfs_seamless')).toBe('NOAA RRFS + NOAA GFS weather model (via Open-Meteo)')
    expect(weatherSourceName('open-meteo:ensemble:ecmwf_aifs025')).toBe('ECMWF AIFS (AI model) weather model (via Open-Meteo)')
    expect(weatherSourceName('open-meteo:ensemble:ecmwf_ifs025')).toBe('ECMWF IFS weather model (via Open-Meteo)')
    expect(weatherSourceName('open-meteo:ensemble:gfs025')).toBe('NOAA GFS weather model (via Open-Meteo)')
    // tokens outside the table keep the older rules
    expect(weatherSourceName('open-meteo:ecmwf_ifs04+icon_seamless+era5')).toBe('ECMWF + DWD ICON + ERA5 reanalysis weather model (via Open-Meteo)')
    expect(weatherSourceName('open-meteo:historical-forecast:gfs_hrrr')).toBe('Archived NOAA HRRR weather-model forecasts (via Open-Meteo)')
  })

  it('phrases each ensemble from the table, AIFS as another model, experimental', () => {
    expect(ensemblePhrase('gfs025', 31)).toBe("31 model runs, each driven by a different member of NOAA's GFS weather ensemble")
    expect(ensemblePhrase('ecmwf_ifs025', 51)).toBe('51 model runs, each driven by a different member of the ECMWF weather ensemble')
    expect(ensemblePhrase('ecmwf_aifs025', 51)).toBe(
      "51 model runs, each driven by a different member of ECMWF's AI weather ensemble (AIFS, another model, experimental)",
    )
    expect(ensemblePhrase('perturbed', 31)).toBe('31 model runs with small random changes to wind, humidity and temperature')
    expect(ensemblePhrase('none', 1)).toBe('One model run with a single weather series (no weather ensemble)')
  })

  it('never says a model is better, smarter, advanced or more accurate', () => {
    const words = MODEL_LABELS.flatMap((m) => [m.label, m.optionTip ?? '', m.ensembleLabel ?? '', m.phrase?.(51) ?? '', m.sourceName])
    for (const w of words) expect(w).not.toMatch(/\b(better|smarter|advanced|cutting-edge|more accurate|safe|low risk)\b/i)
  })
})
