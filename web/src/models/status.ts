// Model status on the web and the default run (brief 7, PLAN-7 §5.1b and D16, CONTRACT §18.0 and §18.4; critique F1).
// Pure: no fetch, no store imports. Shadow first (BRIEF-7): a model still "in testing" (registry status `shadow`) is
// labelled with TAG_TEXT wherever its output appears, and a run made with it is never the run a view opens by default.
// The two id lists follow the backend registry's statuses (D2); web-model-compare's drift test checks them against the
// registry example (web/src/api/__fixtures__/models/weather-models.json) and may change the lists, never the functions.
// Types are structural, so this works before and after the contract's EnsembleKind grows.

/** Ensemble ids whose registry status is `shadow` (D2): the AI ensemble, ECMWF AIFS. */
export const SHADOW_ENSEMBLES: readonly string[] = ['ecmwf_aifs025']

/** Anchor ids whose registry status is `shadow` (D2): NOAA RRFS, used only when HRRR has no data. */
export const SHADOW_ANCHORS: readonly string[] = ['rrfs_conus']

/** The tag (exact, BRIEF-7). */
export const TAG_TEXT = 'In testing: not yet scored'

/** The tag's tooltip (PLAN-7 §6.2). */
export const TAG_TIP = "A new model's forecasts are saved and will be checked against what happened before it is used normally. Until then there is no score for it."

/** The run list's tag tooltip for a run whose first hours used RRFS (PLAN-7 §6.2). */
export const RRFS_RUN_TIP = "This run's first hours used NOAA RRFS because HRRR had no data. In testing: not yet scored."

/** A run summary as far as status is concerned (ForecastSummary; `anchor` is new in brief 7 and optional). */
export interface RunLike {
  run_id: string
  status: string
  ensemble: string
  anchor?: string | null
}

/** The ensemble is a model in testing. */
export function isShadowEnsemble(kind: string | null | undefined): boolean {
  return kind != null && SHADOW_ENSEMBLES.includes(kind)
}

/** The anchor (the 3 km weather of a run's first hours) is a model in testing. */
export function isShadowAnchor(anchor: string | null | undefined): boolean {
  return anchor != null && SHADOW_ANCHORS.includes(anchor)
}

/** The run used a model in testing: its ensemble or its anchor. Such a run carries the tag. */
export function isShadowRun(summary: Pick<RunLike, 'ensemble' | 'anchor'>): boolean {
  return isShadowEnsemble(summary.ensemble) || isShadowAnchor(summary.anchor)
}

/** The run a view opens by default (D16): the newest ready run whose ensemble is not a model in testing (the list is
 *  newest first, SPEC); null when there is none (only runs in testing, or no ready run). RRFS-anchored runs are not
 *  left out: they are the live loop's own runs when HRRR has no data, and they carry the tag. A run a person picked and
 *  the run a forecast job just made are kept by their callers, not decided here. */
export function defaultRunOf<T extends RunLike>(forecasts: readonly T[] | null | undefined): T | null {
  return forecasts?.find((f) => f.status === 'ready' && !isShadowEnsemble(f.ensemble)) ?? null
}
