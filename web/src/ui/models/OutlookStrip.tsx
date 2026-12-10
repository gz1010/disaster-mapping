// "Model fire-weather outlook (experimental)" (brief 7, PLAN-7 §5.6, §6.2, §7.7 M3; D6, D14, F7): its own box, under
// the official NWS block and never merged with it. For each of the next 10 local days and each model: how many of the
// model's runs have at least one dry and windy hour in the wider area (25 km boxes), as "{k} of {n} runs" with a bar,
// and the highest middle-run fire weather severity. The ECMWF AIFS row sits behind a switch that is off by default and
// not remembered between loads (D14); with it on, the 6-hour legend line shows (F7). Zero is never an all-clear.
// Wide (the Command drawer): a 10-column strip with the model names on the left. Narrow (phones, the Forensic panel):
// a vertical list of days with the models as lines inside (container query in styles/models.css).
import { RotateCcw } from 'lucide-react'
import { useMemo } from 'react'
import type { FireWeatherOutlookResponse, WeatherModelInfo } from '../../api/types'
import { safeHref } from '../../lib/dataCredits'
import { modelStatusTag, useWeatherModels } from '../../models/registry'
import { useFireWeatherOutlook, useModelCompareUi } from '../../state/modelCompare'
import { Spinner, Switch } from '../controls'
import { compareCredits } from './compareModel'
import {
  OUTLOOK_ERROR,
  OUTLOOK_LEGEND,
  OUTLOOK_LEGEND_AIFS,
  OUTLOOK_LOADING,
  OUTLOOK_SUBTITLE,
  OUTLOOK_SWITCH,
  OUTLOOK_SWITCH_TIP,
  OUTLOOK_TITLE,
  OUTLOOK_ZERO_NOTE,
  TRY_AGAIN,
} from './modelCopy'
import { anyZero, hasAiRow, outlookModels, outlookRows } from './outlookModel'
import { TestingTag } from './TestingTag'
import '../../styles/models.css'

export function OutlookStrip({ incidentId }: { incidentId: string }) {
  const q = useFireWeatherOutlook(incidentId)
  const { models: registry } = useWeatherModels()
  const aiOn = useModelCompareUi((s) => s.aifsFor === incidentId)
  const setAifs = useModelCompareUi((s) => s.setAifs)
  const d = q.data && q.data.incident_id === incidentId ? q.data : null
  return (
    <OutlookView d={d} loading={q.loading} error={q.error} onRetry={q.refresh} aiOn={aiOn} onAi={(on) => setAifs(incidentId, on)} registry={registry} />
  )
}

/** The box for one state of the outlook answer (OutlookStrip.test.ts). */
export function OutlookView({
  d,
  loading,
  error,
  onRetry,
  aiOn,
  onAi,
  registry,
}: {
  d: FireWeatherOutlookResponse | null
  loading: boolean
  error: string | null
  onRetry: () => void
  aiOn: boolean
  onAi: (on: boolean) => void
  registry: readonly WeatherModelInfo[]
}) {
  return (
    <section className="mdl-box mdl-outlook" data-model-outlook="">
      <h3 className="mdl-box-h">{OUTLOOK_TITLE}</h3>
      <p className="mdl-sub">{OUTLOOK_SUBTITLE}</p>
      {d ? (
        d.state === 'ok' && d.days.length > 0 ? (
          <OutlookBody d={d} aiOn={aiOn} onAi={onAi} registry={registry} />
        ) : (
          <div className="mdl-state">
            {d.reason && <p>{d.reason}</p>}
            {d.state === 'unavailable' && (
              <button type="button" className="mdl-link-btn" onClick={onRetry} disabled={loading}>
                <RotateCcw size={12} aria-hidden="true" /> {TRY_AGAIN}
              </button>
            )}
          </div>
        )
      ) : error && !loading ? (
        <p className="mdl-state" role="alert">
          {OUTLOOK_ERROR}{' '}
          <button type="button" className="mdl-link-btn" onClick={onRetry}>
            <RotateCcw size={12} aria-hidden="true" /> {TRY_AGAIN}
          </button>
        </p>
      ) : (
        <p className="mdl-state" role="status">
          <Spinner size={12} /> {OUTLOOK_LOADING}
        </p>
      )}
    </section>
  )
}

function OutlookBody({ d, aiOn, onAi, registry }: { d: FireWeatherOutlookResponse; aiOn: boolean; onAi: (on: boolean) => void; registry: readonly WeatherModelInfo[] }) {
  const models = useMemo(() => outlookModels(d, aiOn), [d, aiOn])
  const rows = useMemo(() => outlookRows(d, models), [d, models])
  const credits = useMemo(() => compareCredits(models, registry), [models, registry])
  const showAi = aiOn && models.some((m) => m.family === 'ai')
  const tagOf = (m: (typeof models)[number]) => modelStatusTag(m.id, m.status)
  return (
    <>
      {hasAiRow(d) && (
        <div className="mdl-switch-row">
          <Switch checked={aiOn} onChange={onAi} label={OUTLOOK_SWITCH} tip={OUTLOOK_SWITCH_TIP} />
          <span className="mdl-switch-text" aria-hidden="true" onClick={() => onAi(!aiOn)}>
            {OUTLOOK_SWITCH}
          </span>
        </div>
      )}
      <div className="mdl-ol">
        <div className="mdl-ol-labels">
          <span className="mdl-ol-corner" />
          {models.map((m) => {
            const tag = tagOf(m)
            return (
              <span key={m.id} className={`mdl-ol-label${m.family === 'ai' ? ' is-ai' : ''}`}>
                <span>{m.label}</span>
                {tag && <TestingTag tag={tag} />}
              </span>
            )
          })}
        </div>
        <ol className="mdl-ol-days">
          {rows.map((r) => (
            <li key={r.date} className="mdl-ol-day">
              <span className="mdl-ol-date">{r.label}</span>
              <ul className="mdl-ol-cells">
                {r.cells.map((c, i) => {
                  const m = models[i]
                  return (
                    <li key={c.modelId} className={`mdl-ol-cell${m.family === 'ai' ? ' is-ai' : ''}${c.zero ? ' is-zero' : ''}${c.noData ? ' is-nodata' : ''}`} data-tip={c.long}>
                      <span className="mdl-ol-model">{m.label}</span>
                      <span className="mdl-ol-count">{c.text}</span>
                      {!c.noData && (
                        <span className="mdl-ol-bar" aria-hidden="true">
                          <i style={{ width: `${Math.round(c.frac * 100)}%` }} />
                        </span>
                      )}
                      {c.zero && <span className="mdl-ol-more">{OUTLOOK_ZERO_NOTE}</span>}
                      {c.ffwi && <span className="mdl-ol-more">{c.ffwi}</span>}
                    </li>
                  )
                })}
              </ul>
            </li>
          ))}
        </ol>
      </div>
      <p className="mdl-note">{OUTLOOK_LEGEND}</p>
      {showAi && <p className="mdl-note">{OUTLOOK_LEGEND_AIFS}</p>}
      {anyZero(rows) && <p className="mdl-note">{OUTLOOK_ZERO_NOTE}</p>}
      <p className="mdl-credits">
        {credits.map((c) => (
          <span key={c.id} className="mdl-credit-line">
            {safeHref(c.href) ? (
              <a href={safeHref(c.href)} target="_blank" rel="noopener noreferrer">
                {c.text}
              </a>
            ) : (
              c.text
            )}
          </span>
        ))}
      </p>
    </>
  )
}
