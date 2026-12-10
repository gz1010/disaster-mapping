// A layer's own time for its card's "How old" line (brief 7, PLAN-7 §6.5: "Every 'How old' line ends with the
// layer's own time when the app has it"; review R3). Pure: the rows pass the result to their "i" (LayerInfoButton
// `shown`), and howToRead.ts howOldLine adds "Shown: {time}.".
//   - The Public flood key (ui/public/FloodKey.tsx): the item's own time (the satellite pass), else the time its words
//     carry: the NWS forecast's issue time ("issued {time}", the same format as the item) and FEMA's effective dates
//     ("effective {date}", ui/public/floodView.ts nfhlEffective).
//   - Forensic's fire Layers tab (ui/LayersTab.tsx): the selected forecast run's issue time, as Command's Layers drawer
//     has it (ui/shell/LayersPanel.tsx). Its other rows keep no single time of their own there.
import type { FloodMapResponse } from '../../api/types'
import { fimMapped } from '../../official/floodModel'
import { fmtAt, type TimeFmt } from '../../lib/time'
import type { LayerKey } from '../../state/store'
import { nfhlEffective, type FloodKeyItem } from '../public/floodView'

/** The time for a Public flood key item's card, or null when the app has none. */
export function floodKeyShown(
  it: Pick<FloodKeyItem, 'key' | 'time'>,
  o: { fim: FloodMapResponse | null; nfhl: FloodMapResponse | null; tf: TimeFmt; nowMs: number },
): string | null {
  if (it.time) return it.time
  if (it.key === 'floodplain') return nfhlEffective(o.nfhl, o.tf.tz)
  if (it.key === 'forecast' && fimMapped(o.fim)) {
    const ref = o.fim?.reference_ms ?? o.fim?.updated_ms
    return typeof ref === 'number' && Number.isFinite(ref) ? fmtAt(ref, o.tf, { zone: true, year: 'auto', refMs: o.nowMs }) : null
  }
  return null
}

/** The time for a Forensic fire layer row's card: the forecast run's issue time (`issuedMs`), else null. */
export function forensicShown(k: LayerKey, issuedMs: number | null | undefined, tf: TimeFmt): string | null {
  return k === 'forecast' && typeof issuedMs === 'number' && Number.isFinite(issuedMs) ? fmtAt(issuedMs, tf, { zone: true }) : null
}
