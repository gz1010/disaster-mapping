// The weather-model routes of the Disaster Mapping API (brief 7, PLAN-7 §3.4 and §4.4, CONTRACT §18.2; SPEC §6):
// the registry (GET /api/weather-models), the model comparison at a fire (GET /api/incidents/{id}/model-compare) and
// the 10-day model fire-weather outlook (GET /api/incidents/{id}/fire-weather-outlook). Typed helpers next to
// api/client.ts, as api/floods.ts: they reuse its fetchJson, ApiError and base URL. Example answers for tests:
// api/__fixtures__/models/ (made by `uv run python -m fire3d.weather.examples`, checked by
// backend/tests/test_model_fixtures.py). The comparison and the outlook share one upstream fetch on the backend (cached
// 6 h per fire); a past fire answers state "live_only" without any upstream request.
import { API_BASE, fetchJson, type FetchOptions } from './client'
import type { FireWeatherOutlookResponse, ModelCompareResponse, WeatherModelsResponse } from './types'

const api = (path: string) => `${API_BASE}/api${path}`
const enc = encodeURIComponent

/** `/api/weather-models` (allowed registry rows only; cached an hour by the browser). */
export const weatherModelsUrl = (): string => api('/weather-models')
/** `/api/incidents/{id}/model-compare`. */
export const modelCompareUrl = (incidentId: string): string => api(`/incidents/${enc(incidentId)}/model-compare`)
/** `/api/incidents/{id}/fire-weather-outlook`. */
export const fireWeatherOutlookUrl = (incidentId: string): string => api(`/incidents/${enc(incidentId)}/fire-weather-outlook`)

export const getWeatherModels = (opts?: FetchOptions) => fetchJson<WeatherModelsResponse>(weatherModelsUrl(), opts)
export const getModelCompare = (incidentId: string, opts?: FetchOptions) => fetchJson<ModelCompareResponse>(modelCompareUrl(incidentId), opts)
export const getFireWeatherOutlook = (incidentId: string, opts?: FetchOptions) => fetchJson<FireWeatherOutlookResponse>(fireWeatherOutlookUrl(incidentId), opts)
