// Shared option lists for menus and panels.
import type { AircraftCategory, EnsembleKind } from '../api/types'
import type { LatticeField, VisualStyle } from '../state/store'
import { ENSEMBLE_MODELS, type ModelEnsembleId, type ModelLabel } from '../models/labels'

export const STYLE_OPTIONS: { value: VisualStyle; label: string; desc: string }[] = [
  { value: 'hybrid', label: 'Hybrid', desc: 'Photographic terrain + golden data lattice over the fire' },
  { value: 'realistic', label: 'Realistic', desc: 'Natural light, smoke and flames; no lattice or telemetry' },
  { value: 'parametric', label: 'Parametric', desc: 'Dark relief; everything drawn as glowing points and lines' },
]

export const LATTICE_FIELDS: { value: LatticeField; label: string; desc: string }[] = [
  { value: 'activity', label: 'Activity', desc: 'Recency of burning + front proximity' },
  { value: 'probability', label: 'Probability', desc: 'Forecast burn probability' },
  { value: 'elevation', label: 'Elevation', desc: 'Terrain height' },
  { value: 'slope', label: 'Slope', desc: 'Terrain steepness' },
  { value: 'canopy', label: 'Canopy', desc: 'LANDFIRE canopy cover' },
]

export const EXAGGERATIONS = [1, 1.5, 2, 3]

export const CATEGORY_LABEL: Record<AircraftCategory, string> = {
  airtanker: 'Airtanker',
  helicopter: 'Helicopter',
  air_attack: 'Air attack',
  lead_plane: 'Lead plane',
  other_fire: 'Other fire',
  unknown: 'Other traffic',
}

/** Labels of the run ensembles: the weather models' from the one web model table (models/labels.ts, brief 7 F9), plus
 *  the two that are not weather models. */
export const ENSEMBLE_LABEL: Record<EnsembleKind, string> = {
  ...ensembleRecord((m) => m.ensembleLabel ?? m.label),
  perturbed: 'Perturbed HRRR',
  none: 'Deterministic',
}

/** Short names of the run ensembles (run lists, toasts): the registry short labels, plus the two that are not weather
 *  models. */
export const ENSEMBLE_SHORT: Record<EnsembleKind, string> = {
  ...ensembleRecord((m) => m.short),
  perturbed: 'Perturbed',
  none: 'None',
}

/** One value per weather-model ensemble of the table (a registry ensemble the contract does not list yet is left out
 *  by the type, and a contract id missing from the table fails labels.test.ts). */
function ensembleRecord(f: (m: ModelLabel) => string): Record<ModelEnsembleId, string> {
  return Object.fromEntries(ENSEMBLE_MODELS.map((m) => [m.id, f(m)])) as Record<ModelEnsembleId, string>
}
