// The official NWS fire-weather block of the weather-model section (brief 7, PLAN-7 §6.2, §7.7 M3): its own box and
// heading, above the model outlook and never merged with it. Each Red Flag Warning or Fire Weather Watch in effect (or
// upcoming) near the live fire: the event and headline verbatim (data-verbatim), the issuing office, the alert's own
// times in its own zone and a link to the NWS product (official/fireWeather.ts and official/model.ts helpers). No alert
// is never an all-clear. The present alerts are read from the same per-URL cache as the map's official runtime, so
// opening this block costs no extra request where the map already asked.
import { ExternalLink } from 'lucide-react'
import { useId } from 'react'
import type { FireWeatherResponse } from '../../official/types'
import { fireWeatherUrl, OFFICIAL_REFRESH_MS } from '../../official/client'
import { fireWeatherNow, type FireWeatherOfficial } from '../../official/model'
import { useJsonQuery } from '../../official/query'
import { fmtWhen } from '../../extras/format'
import { alertTimeFmt } from '../../official/fireWeather'
import { fmtAt, type TimeFmt } from '../../lib/time'
import { useTimeFormat } from '../../state/timeZone'
import { useNow } from '../hooks'
import { OFFICIAL_ERROR, OFFICIAL_LOADING, OFFICIAL_NONE, OFFICIAL_NONE_LINK, OFFICIAL_TITLE } from './modelCopy'
import '../../styles/models.css'

/** The present NWS alerts of the open live fire (`demo`: a simulated bundle, never checked). */
export function OfficialFireWeatherBlock({ incidentId, demo }: { incidentId: string; demo: boolean }) {
  const q = useJsonQuery<FireWeatherResponse>(demo ? null : fireWeatherUrl(incidentId, null), {
    refreshMs: OFFICIAL_REFRESH_MS.fireWeather,
    timeoutMs: 45_000,
    isCurrent: (d) => d.status === 'available' && d.requested_at_ms == null,
  })
  const nowMs = useNow(60_000)
  const tf = useTimeFormat()
  const data = q.data && (q.data.incident_id == null || q.data.incident_id === incidentId) ? q.data : null
  const fw = fireWeatherNow({ data, loading: q.loading, error: q.error }, nowMs, { demo, hasIncident: true, tf })
  return <OfficialFireWeatherView fw={fw} nowMs={nowMs} tf={tf} />
}

/** The block for one state of the official answer (pure: OfficialFireWeatherBlock.test.ts). */
export function OfficialFireWeatherView({ fw, nowMs, tf }: { fw: FireWeatherOfficial; nowMs: number; tf: TimeFmt }) {
  const inEffect = fw.alerts.filter((a) => a.phase === 'active' || a.phase === 'upcoming')
  const titleId = useId()
  return (
    <section className="mdl-box mdl-official" aria-labelledby={titleId} data-official-block="">
      <h3 id={titleId} className="mdl-box-h">
        <span className="mdl-official-tag">Official</span> {OFFICIAL_TITLE}
      </h3>
      {fw.state === 'loading' ? (
        <p className="mdl-state" role="status">
          {OFFICIAL_LOADING}
        </p>
      ) : fw.state === 'unavailable' || fw.state === 'past-date' ? (
        <p className="mdl-state">{fw.reasonCode === 'demo' ? fw.reason : OFFICIAL_ERROR} That is not an all-clear.</p>
      ) : inEffect.length === 0 ? (
        <p className="mdl-state">
          {OFFICIAL_NONE}{' '}
          <a className="mdl-official-link" href={OFFICIAL_NONE_LINK.href} target="_blank" rel="noopener noreferrer">
            {OFFICIAL_NONE_LINK.text}
            <ExternalLink size={11} aria-hidden="true" />
          </a>
        </p>
      ) : (
        <ul className="mdl-official-list">
          {inEffect.map((a) => (
            <li key={a.id} className="mdl-official-alert">
              <p className="mdl-official-event">
                <strong data-verbatim="">{a.event}</strong> <span className="mdl-official-when">{a.timeText}</span>
              </p>
              {a.headline && (
                <p className="mdl-official-quote" data-verbatim="">
                  {a.headline}
                </p>
              )}
              <p className="mdl-official-meta">
                {a.senderName}
                {a.sentMs != null && <> · issued {fmtWhen(a.sentMs, nowMs, alertTimeFmt({ time_zone: a.timeZone ?? null }, tf))}</>}
                {a.url && (
                  <>
                    {' · '}
                    <a className="mdl-official-link" href={a.url} target="_blank" rel="noopener noreferrer">
                      NWS alert
                      <ExternalLink size={11} aria-hidden="true" />
                    </a>
                  </>
                )}
              </p>
            </li>
          ))}
        </ul>
      )}
      {(fw.state === 'active' || fw.state === 'none') && (
        <p className="mdl-note">
          {fw.state === 'active' && <>{fw.caveat} </>}
          Source: {fw.credit}
          {fw.checkedMs != null && <> · checked {fmtAt(fw.checkedMs, tf, { zone: true })}</>}
        </p>
      )}
    </section>
  )
}
