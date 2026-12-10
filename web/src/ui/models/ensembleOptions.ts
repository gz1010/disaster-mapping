// The Forensic run controls' weather-ensemble choice (brief 7, PLAN-7 §6.2 and §7.7 M1, D14): its options, from the
// one web model table (models/labels.ts), with no chain of ternaries. Pure (ensembleOptions.test.ts).
// - Auto, every registry ensemble in registry order, Perturbed and None, as before brief 7.
// - A model in testing (registry status `shadow`, now ECMWF AIFS) is an option of its own row, carrying the tag "In
//   testing: not yet scored": choosing it is the choice of BRIEF-7's "behind a choice or a switch". It is never what
//   Auto picks.
// - Weather-model ensembles need a live fire: Open-Meteo keeps their forecasts for about 90 days.
import type { EnsembleKind, EnsembleRequest } from '../../api/types'
import { ENSEMBLE_MODELS, ENSEMBLE_PAST_TIP, modelLabel } from '../../models/labels'
import { modelStatusTag, type StatusTag } from '../../models/registry'
import { ENSEMBLE_LABEL } from '../options'

export interface EnsembleOption {
  value: EnsembleRequest
  label: string
  tip: string
  disabled: boolean
  /** The tag of a model in testing (shown on the option). */
  tag: StatusTag | null
}

/** What Auto runs: the live default ensemble, or perturbed HRRR for a past fire (unchanged). */
export const AUTO_LIVE: EnsembleKind = 'gfs025'
export const AUTO_PAST: EnsembleKind = 'perturbed'
/** Member counts of the two ensembles that are not weather models. */
const OTHER_MEMBERS: Record<'perturbed' | 'none', number> = { perturbed: 31, none: 1 }

/** The ensemble a request resolves to. */
export function resolveEnsemble(req: EnsembleRequest, live: boolean): EnsembleKind {
  return req === 'auto' ? (live ? AUTO_LIVE : AUTO_PAST) : req
}

/** The member count of an ensemble: the table's for a weather model, else perturbed 31 and none 1. */
export function ensembleMembers(kind: EnsembleKind): number {
  return modelLabel(kind)?.members ?? OTHER_MEMBERS[kind as 'perturbed' | 'none'] ?? 1
}

/** The options in two rows: the usual choices first, then each model in testing on a row of its own with its tag. */
export function ensembleOptions(live: boolean): { main: EnsembleOption[]; testing: EnsembleOption[] } {
  const auto: EnsembleOption = {
    value: 'auto',
    label: 'Auto',
    tip: live ? `Live: ${ENSEMBLE_LABEL[AUTO_LIVE]} (${ensembleMembers(AUTO_LIVE)} members)` : `Historical: perturbed HRRR (${ensembleMembers(AUTO_PAST)} members)`,
    disabled: false,
    tag: null,
  }
  const models = ENSEMBLE_MODELS.map(
    (m): EnsembleOption => ({
      value: m.id as EnsembleKind,
      label: m.optionLabel ?? m.label,
      tip: live ? (m.optionTip ?? m.label) : ENSEMBLE_PAST_TIP,
      disabled: !live,
      tag: modelStatusTag(m.id, m.status),
    }),
  )
  const rest: EnsembleOption[] = [
    { value: 'perturbed', label: 'Perturbed', tip: '31 members: AR(1) perturbations of wind, RH and temperature', disabled: false, tag: null },
    { value: 'none', label: 'None', tip: 'Single deterministic run', disabled: false, tag: null },
  ]
  return { main: [auto, ...models.filter((o) => !o.tag), ...rest], testing: models.filter((o) => o.tag) }
}
