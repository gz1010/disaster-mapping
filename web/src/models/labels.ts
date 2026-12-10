// The one web model table (brief 7, PLAN-7 §6.2, critique F9 and F10; CONTRACT §18.4 and §18.6). One row per weather
// model of the backend registry (backend/fire3d/weather/registry.py, served by GET /api/weather-models), with every name
// the web prints for it: the registry label and short label, the Forensic option label and tip, the old ensemble label
// (ui/options.ts ENSEMBLE_LABEL), the ensemble phrase (lib/plainLanguage.ts ensemblePhrase) and the source name
// (lib/plainLanguage.ts weatherSourceName, from the Open-Meteo `models=` tokens of a weather source string).
// Nothing else on the web spells out a weather model's name. `perturbed` and `none` are not weather models: they stay
// in ui/options.ts. labels.test.ts checks id, label, short, members, family and status against the registry example
// (api/__fixtures__/models/weather-models.json), and models/status.ts's two shadow lists against the same statuses.
// Pure data: no fetch, no store.
import type { EnsembleKind, ModelStatus, WeatherModelFamily, WeatherModelRole } from '../api/types'

export interface ModelLabel {
  /** Registry id ("ecmwf_aifs025"). */
  id: string
  /** The registry label ("ECMWF AIFS 51 (AI)"). */
  label: string
  /** The registry short label ("AIFS"). */
  short: string
  members: number
  family: WeatherModelFamily
  role: WeatherModelRole
  /** Registry status (D2): `shadow` carries the tag "In testing: not yet scored" (models/status.ts). */
  status: ModelStatus
  /** The Forensic ensemble choice's label (ensembles only). */
  optionLabel: string | null
  /** The Forensic ensemble choice's tip (ensembles only). */
  optionTip: string | null
  /** The ensemble's label in run details and lists (the former ENSEMBLE_LABEL; ensembles only). */
  ensembleLabel: string | null
  /** How a run's members were made, in words (ensemblePhrase; ensembles only). */
  phrase: ((n: number) => string) | null
  /** Open-Meteo `models=` tokens (and the registry id) that name this model in a weather source string. */
  tokens: readonly string[]
  /** The name weatherSourceName prints for it. */
  sourceName: string
}

/** The disabled tip of an Open-Meteo ensemble for a past fire (unchanged wording). */
export const ENSEMBLE_PAST_TIP = 'Open-Meteo ensembles cover only the last ~90 days'

/** Every registry model, in registry order (anchors, fill, ensembles). */
export const MODEL_LABELS: readonly ModelLabel[] = [
  {
    id: 'hrrr',
    label: 'NOAA HRRR (3 km)',
    short: 'HRRR',
    members: 1,
    family: 'physics',
    role: 'anchor',
    status: 'default',
    optionLabel: null,
    optionTip: null,
    ensembleLabel: null,
    phrase: null,
    tokens: ['gfs_hrrr', 'hrrr', 'ncep_hrrr_conus'],
    sourceName: 'NOAA HRRR',
  },
  {
    id: 'rrfs_conus',
    label: 'NOAA RRFS (3 km)',
    short: 'RRFS',
    members: 1,
    family: 'physics',
    role: 'anchor',
    status: 'shadow',
    optionLabel: null,
    optionTip: null,
    ensembleLabel: null,
    phrase: null,
    tokens: ['ncep_rrfs_conus', 'rrfs_conus'],
    sourceName: 'NOAA RRFS',
  },
  {
    id: 'gfs_seamless',
    label: 'NOAA GFS (13 km)',
    short: 'GFS',
    members: 1,
    family: 'physics',
    role: 'fill',
    status: 'default',
    optionLabel: null,
    optionTip: null,
    ensembleLabel: null,
    phrase: null,
    tokens: ['gfs_seamless'],
    sourceName: 'NOAA GFS',
  },
  {
    id: 'gfs025',
    label: 'GFS 31',
    short: 'GFS',
    members: 31,
    family: 'physics',
    role: 'ensemble',
    status: 'default',
    optionLabel: 'GFS 31',
    optionTip: 'GFS 0.25° ensemble, 31 members',
    ensembleLabel: 'GFS 0.25° ensemble',
    phrase: (n) => `${n} model runs, each driven by a different member of NOAA's GFS weather ensemble`,
    tokens: ['gfs025'],
    sourceName: 'NOAA GFS',
  },
  {
    id: 'ecmwf_ifs025',
    label: 'ECMWF 51',
    short: 'ECMWF',
    members: 51,
    family: 'physics',
    role: 'ensemble',
    status: 'shown',
    optionLabel: 'ECMWF 51',
    optionTip: 'ECMWF IFS 0.25° ensemble, 51 members',
    ensembleLabel: 'ECMWF IFS 0.25° ensemble',
    phrase: (n) => `${n} model runs, each driven by a different member of the ECMWF weather ensemble`,
    tokens: ['ecmwf_ifs025'],
    sourceName: 'ECMWF IFS',
  },
  {
    id: 'ecmwf_aifs025',
    label: 'ECMWF AIFS 51 (AI)',
    short: 'AIFS',
    members: 51,
    family: 'ai',
    role: 'ensemble',
    status: 'shadow',
    optionLabel: 'ECMWF AIFS 51 (AI)',
    optionTip: "Another model, experimental. ECMWF's AI weather model: 51 runs, boxes of about 25 km, 6-hourly steps filled in to hourly. In testing: not yet scored.",
    ensembleLabel: 'ECMWF AIFS 0.25° ensemble (AI)',
    phrase: (n) => `${n} model runs, each driven by a different member of ECMWF's AI weather ensemble (AIFS, another model, experimental)`,
    tokens: ['ecmwf_aifs025'],
    sourceName: 'ECMWF AIFS (AI model)',
  },
]

/** The weather-model ensembles a fire run can be driven by (role `ensemble`), in registry order. */
export type ModelEnsembleId = Exclude<EnsembleKind, 'perturbed' | 'none'>

const BY_ID = new Map(MODEL_LABELS.map((m) => [m.id, m]))

/** The row of a registry id, or null for an id outside the table. */
export function modelLabel(id: string | null | undefined): ModelLabel | null {
  return (id != null && BY_ID.get(id)) || null
}

/** The weather-model ensembles (role `ensemble`), in registry order: the Forensic choice lists them in this order. */
export const ENSEMBLE_MODELS: readonly ModelLabel[] = MODEL_LABELS.filter((m) => m.role === 'ensemble')

/** True for an ensemble id that is a registry weather model (not `perturbed` or `none`). */
export function isModelEnsemble(kind: string | null | undefined): kind is ModelEnsembleId {
  return modelLabel(kind)?.role === 'ensemble'
}

/** The source name of one Open-Meteo token ("ncep_rrfs_conus" -> "NOAA RRFS"), or null for a token outside the table. */
export function sourceNameOfToken(token: string): string | null {
  const t = token.toLowerCase()
  return MODEL_LABELS.find((m) => m.tokens.includes(t))?.sourceName ?? null
}

/** The family's group name in the comparison panel (PLAN-7 §6.2). */
export const FAMILY_LABEL: Record<WeatherModelFamily, string> = {
  physics: 'Physics-based models',
  ai: 'AI model',
}
