// The model comparison and the model outlook on the web (brief 7, PLAN-7 §5.5-5.6, §7.7 M2-M3, D14): the panel's UI
// state and the two queries.
// - "Do the weather models agree?" is a closed disclosure on every load (D14: opening it is the choice to see a model in
//   testing); it is open only for the fire it was opened on, and the comparison is fetched only while it is open.
// - The outlook's ECMWF AIFS row sits behind a switch that is off by default, for one fire, and never remembered
//   between loads (no URL, no storage).
// Nothing here is read in Public (the section is mounted only in Command and Forensic).
import { create } from 'zustand'
import { fireWeatherOutlookUrl, modelCompareUrl } from '../api/models'
import type { FireWeatherOutlookResponse, ModelCompareResponse } from '../api/types'
import { useCachedJsonQuery, type CachedQueryState } from '../extras/jsonQuery'
import type { CompareChartVariable } from '../ui/models/modelCopy'

/** The backend caches the upstream answer 6 h per fire; the panel looks again every 30 min while it shows live data. */
export const MODEL_COMPARE_REFRESH_MS = 30 * 60_000
/** One upstream fetch can take a while on a cold cache (four models, ten days). */
export const MODEL_COMPARE_TIMEOUT_MS = 60_000

export interface ModelCompareUiState {
  /** The fire whose comparison is open (null = closed). */
  openFor: string | null
  variable: CompareChartVariable
  /** The table instead of the chart. */
  table: boolean
  /** The fire whose outlook shows the ECMWF AIFS row (null = off). */
  aifsFor: string | null
  setOpen: (incidentId: string | null, open: boolean) => void
  setVariable: (v: CompareChartVariable) => void
  setTable: (on: boolean) => void
  setAifs: (incidentId: string | null, on: boolean) => void
}

export const useModelCompareUi = create<ModelCompareUiState>((set) => ({
  openFor: null,
  variable: 'wind',
  table: false,
  aifsFor: null,
  setOpen: (incidentId, open) => set({ openFor: open && incidentId ? incidentId : null }),
  setVariable: (variable) => set({ variable }),
  setTable: (table) => set({ table }),
  setAifs: (incidentId, on) => set({ aifsFor: on && incidentId ? incidentId : null }),
}))

/** Back to the start state (tests). */
export function resetModelCompareUi(): void {
  useModelCompareUi.setState({ openFor: null, variable: 'wind', table: false, aifsFor: null })
}

const live = (d: { state: string }) => d.state === 'ok'

/** GET /api/incidents/{id}/model-compare while `enabled` (the disclosure is open); null id or disabled = idle. */
export function useModelCompare(incidentId: string | null, enabled: boolean): CachedQueryState<ModelCompareResponse> {
  return useCachedJsonQuery<ModelCompareResponse>(incidentId && enabled ? modelCompareUrl(incidentId) : null, {
    refreshMs: MODEL_COMPARE_REFRESH_MS,
    timeoutMs: MODEL_COMPARE_TIMEOUT_MS,
    isCurrent: live,
  })
}

/** GET /api/incidents/{id}/fire-weather-outlook while the section is shown; null id = idle. */
export function useFireWeatherOutlook(incidentId: string | null): CachedQueryState<FireWeatherOutlookResponse> {
  return useCachedJsonQuery<FireWeatherOutlookResponse>(incidentId ? fireWeatherOutlookUrl(incidentId) : null, {
    refreshMs: MODEL_COMPARE_REFRESH_MS,
    timeoutMs: MODEL_COMPARE_TIMEOUT_MS,
    isCurrent: live,
  })
}
