// The weather-model registry on the web (brief 7, PLAN-7 §7.7, CONTRACT §18.4): `useWeatherModels()` reads
// GET /api/weather-models (allowed registry rows only, cached in memory and by the browser for an hour), and
// `modelStatusTag(id)` gives the tag "In testing: not yet scored" with its tip for a model whose registry status is
// `shadow`. The names the web prints come from models/labels.ts (the one web model table); the served rows add the
// notes, credits, reach and terms. Shadow first (BRIEF-7): nothing here is ever shown in Public.
import { weatherModelsUrl } from '../api/models'
import type { ModelStatus, WeatherModelInfo, WeatherModelsResponse } from '../api/types'
import { useCachedJsonQuery } from '../extras/jsonQuery'
import { modelLabel } from './labels'
import { isShadowEnsemble, isShadowRun, RRFS_RUN_TIP, TAG_TEXT, TAG_TIP, type RunLike } from './status'

/** The registry answer changes only with a backend release: refresh hourly, like its Cache-Control. */
export const WEATHER_MODELS_REFRESH_MS = 3_600_000

export interface WeatherModelsState {
  models: WeatherModelInfo[]
  loading: boolean
  error: string | null
}

/** GET /api/weather-models, shared by every reader (one request, kept in memory). `enabled` false = no request. */
export function useWeatherModels(enabled = true): WeatherModelsState {
  const q = useCachedJsonQuery<WeatherModelsResponse>(enabled ? weatherModelsUrl() : null, { refreshMs: WEATHER_MODELS_REFRESH_MS })
  return { models: q.data?.models ?? [], loading: q.loading, error: q.error }
}

export interface StatusTag {
  text: string
  tip: string
}

/** The tag of a model in testing (registry status `shadow`), else null. `status` (a served or recorded status) wins
 *  over the table's, so a run made while a model was in testing keeps its tag. */
export function modelStatusTag(id: string | null | undefined, status?: ModelStatus | null): StatusTag | null {
  const s = status ?? modelLabel(id)?.status ?? null
  return s === 'shadow' ? { text: TAG_TEXT, tip: TAG_TIP } : null
}

/** The tag of a run in testing (an AIFS run, or a run whose first hours used RRFS: critique F3), with the run list's
 *  tip for each case, else null. The same rule as the readout's run line (location/describe.ts testingTag). */
export function runStatusTag(run: RunLike | Pick<RunLike, 'ensemble' | 'anchor'>): StatusTag | null {
  if (!isShadowRun(run)) return null
  return { text: TAG_TEXT, tip: isShadowEnsemble(run.ensemble) ? TAG_TIP : RRFS_RUN_TIP }
}

/** The tag's tip without its closing "In testing: not yet scored." when the tag itself is shown next to it. */
export function tagReason(tag: StatusTag): string {
  return tag.tip.replace(/\s*In testing: not yet scored\.?\s*$/, '')
}
