// The weather-model block (brief 7, PLAN-7 §5.5, web-model-compare) of the Command Analysis drawer (a live fire, the
// Command preset only) and the Forensic Analysis tab (any built fire): "Do the weather models agree?" as a closed
// disclosure (D14), then the official NWS fire-weather block and the model fire-weather outlook in their own boxes.
// Never in Public: the map workspace's Public preset renders nothing here (the Public guard test checks it).
import { useShallow } from 'zustand/react/shallow'
import { useStore } from '../../state/store'
import { isDemoBundle } from '../../state/workspace'
import { ModelCompare } from './ModelCompare'
import { useModelsSectionFor, type ModelsWhere } from './modelsPlacement'
import { OfficialFireWeatherBlock } from './OfficialFireWeatherBlock'
import { OutlookStrip } from './OutlookStrip'
import '../../styles/models.css'

export function ModelsSection({ where }: { where: ModelsWhere }) {
  const id = useModelsSectionFor(where)
  const { live, demo } = useStore(useShallow((s) => ({ live: s.manifest?.mode === 'live', demo: isDemoBundle(s.manifest?.id, s.manifest) })))
  if (!id) return null
  return (
    <div className={`mdl-section is-${where}`} data-models-section={where}>
      <ModelCompare incidentId={id} chartHeight={where === 'command' ? 190 : 180} />
      {/* official first, in its own box; a past fire's alerts at its time are in the Evidence tab and the feed */}
      {live && <OfficialFireWeatherBlock incidentId={id} demo={demo} />}
      <OutlookStrip incidentId={id} />
    </div>
  )
}
