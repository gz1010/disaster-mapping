// The weather-ensemble choice of Forensic's run controls (brief 7, PLAN-7 §7.7 M1, D14): one radio group in two rows,
// the usual choices (Auto, GFS 31, ECMWF 51, Perturbed, None) and, on a row of its own, each model in testing (ECMWF
// AIFS 51 (AI)) with the tag "In testing: not yet scored". The segmented look of ui/controls.tsx; options from
// ensembleOptions.ts.
import type { EnsembleRequest } from '../../api/types'
import { ensembleOptions, type EnsembleOption } from './ensembleOptions'
import '../../styles/models.css'

function OptionButton({ o, checked, onChange }: { o: EnsembleOption; checked: boolean; onChange: (v: EnsembleRequest) => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      className={`seg-btn ${o.tag ? 'mdl-ens-testing' : ''}`}
      data-tip={o.tip}
      disabled={o.disabled}
      onClick={() => !checked && onChange(o.value)}
    >
      <span className="mdl-ens-label">{o.label}</span>
      {o.tag && <span className="mdl-tag mdl-tag-in-btn">{o.tag.text}</span>}
    </button>
  )
}

export function EnsembleChoice({ value, live, onChange }: { value: EnsembleRequest; live: boolean; onChange: (v: EnsembleRequest) => void }) {
  const { main, testing } = ensembleOptions(live)
  return (
    <div className="mdl-ens" role="radiogroup" aria-label="Weather ensemble">
      <div className="seg seg-sm seg-fill">
        {main.map((o) => (
          <OptionButton key={o.value} o={o} checked={o.value === value} onChange={onChange} />
        ))}
      </div>
      {testing.length > 0 && (
        <div className="seg seg-sm seg-fill mdl-ens-row">
          {testing.map((o) => (
            <OptionButton key={o.value} o={o} checked={o.value === value} onChange={onChange} />
          ))}
        </div>
      )}
    </div>
  )
}
