// The weather-model block (brief 7, PLAN-7 §5.5, web-model-compare) of the Command Analysis drawer (a live fire, the
// Command preset only) and the Forensic Analysis tab (any built fire): "Do the weather models agree?" as a closed
// disclosure (D14), then the official NWS fire-weather block and the model fire-weather outlook in their own boxes.
// Never in Public: the map workspace's Public preset renders nothing here (the Public guard test checks it).
import { ModelCompare } from './ModelCompare'
import { useModelsSectionFor, type ModelsWhere } from './modelsPlacement'
import '../../styles/models.css'

export function ModelsSection({ where }: { where: ModelsWhere }) {
  const id = useModelsSectionFor(where)
  if (!id) return null
  return (
    <div className={`mdl-section is-${where}`} data-models-section={where}>
      <ModelCompare incidentId={id} chartHeight={where === 'command' ? 190 : 180} />
    </div>
  )
}
