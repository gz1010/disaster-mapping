// "Do the weather models agree?" (brief 7, PLAN-7 §5.5, §6.2, §7.7 M2; D14): a closed disclosure in the Command
// Analysis drawer (live fire) and the Forensic Analysis tab. The button shows the title and the tag line "Includes ECMWF
// AIFS, in testing: not yet scored"; it starts closed on every load (aria-expanded false), and opening it is the
// choice to see the model in testing. Only then is the comparison fetched. Open: the subtitle, one variable at a time
// (Wind · Humidity · Temperature · Rain), the chart or its table, the legend in two groups ("Physics-based models", "AI
// model · In testing: not yet scored"), the caption, the day sentences with the thresholds line, and the credits.
// Backend reasons (past fire, quota, a model with no data) are shown verbatim. Model output only: never official text,
// never in Public (ModelsSection.tsx is mounted in Command and Forensic only).
import { ChevronDown, RotateCcw } from 'lucide-react'
import { useId, useMemo, type ReactNode } from 'react'
import { useShallow } from 'zustand/react/shallow'
import type { CompareModel, ModelCompareResponse, WeatherModelInfo } from '../../api/types'
import { safeHref } from '../../lib/dataCredits'
import { fmtAt } from '../../lib/time'
import { modelStatusTag, useWeatherModels } from '../../models/registry'
import { useModelCompare, useModelCompareUi } from '../../state/modelCompare'
import { useTimeFormatFor } from '../../state/timeZone'
import { useWorkspace } from '../../state/workspace'
import { Segmented, Spinner } from '../controls'
import {
  chartSeries,
  compareCredits,
  daySentence,
  dayKind,
  hasValues,
  modelGroups,
  sampleTimesText,
  tableRows,
  unavailableLine,
  seriesLooks,
  variableUnit,
  type ChartSeries,
  type SeriesLook,
} from './compareModel'
import { ModelCompareChart } from './ModelCompareChart'
import {
  COMPARE_CAPTION,
  COMPARE_ERROR,
  COMPARE_LOADING,
  COMPARE_SUBTITLE,
  COMPARE_TAG_LINE,
  COMPARE_TITLE,
  DAYS_HEADING,
  LEGEND_BAND,
  LEGEND_THIN,
  PHYSICS_GROUP_HEADER,
  SHOW_CHART,
  SHOW_TABLE,
  TABLE_CAPTION,
  thresholdsLine,
  TRY_AGAIN,
  VARIABLE_LABEL,
  type CompareChartVariable,
} from './modelCopy'
import { TestingTag } from './TestingTag'
import '../../styles/models.css'

const VARIABLES: CompareChartVariable[] = ['wind', 'rh', 'temp', 'rain']

/** The disclosure. `incidentId` is the open fire; the panel is open only for the fire it was opened on. */
export function ModelCompare({ incidentId, chartHeight }: { incidentId: string; chartHeight?: number }) {
  const open = useModelCompareUi((s) => s.openFor === incidentId)
  const setOpen = useModelCompareUi((s) => s.setOpen)
  const bodyId = useId()
  return (
    <section className={`mdl-box mdl-compare${open ? ' is-open' : ''}`} data-model-compare="">
      <h3 className="mdl-disclosure-h">
        <button type="button" className="mdl-disclosure" aria-expanded={open} aria-controls={bodyId} onClick={() => setOpen(incidentId, !open)}>
          <ChevronDown size={14} aria-hidden="true" className="mdl-chev" />
          <span className="mdl-disclosure-text">
            <span className="mdl-disclosure-title">{COMPARE_TITLE}</span>
            <span className="mdl-disclosure-tag">{COMPARE_TAG_LINE}</span>
          </span>
        </button>
      </h3>
      <div id={bodyId} className="mdl-compare-body" hidden={!open}>
        {open && <CompareBody incidentId={incidentId} chartHeight={chartHeight} />}
      </div>
    </section>
  )
}

function CompareBody({ incidentId, chartHeight }: { incidentId: string; chartHeight?: number }) {
  const q = useModelCompare(incidentId, true)
  const { models: registry } = useWeatherModels()
  const d = q.data && q.data.incident_id === incidentId ? q.data : null
  return (
    <>
      <p className="mdl-sub">{COMPARE_SUBTITLE}</p>
      {d ? (
        d.state === 'ok' && hasValues(d) ? (
          <CompareView d={d} registry={registry} chartHeight={chartHeight} />
        ) : (
          <CompareReason d={d} onRetry={q.refresh} loading={q.loading} />
        )
      ) : q.error && !q.loading ? (
        <p className="mdl-state" role="alert">
          {COMPARE_ERROR}{' '}
          <button type="button" className="mdl-link-btn" onClick={q.refresh}>
            <RotateCcw size={12} aria-hidden="true" /> {TRY_AGAIN}
          </button>
        </p>
      ) : (
        <p className="mdl-state" role="status">
          <Spinner size={12} /> {COMPARE_LOADING}
        </p>
      )}
    </>
  )
}

/** A past fire (live only), every model unavailable or the request budget: the backend's sentence verbatim. */
export function CompareReason({ d, onRetry, loading }: { d: ModelCompareResponse; onRetry: () => void; loading: boolean }) {
  const lines = d.models.filter((m) => m.state !== 'ok').map(unavailableLine)
  return (
    <div className="mdl-state">
      {d.reason && <p>{d.reason}</p>}
      {lines.length > 0 && (
        <ul className="mdl-unavail">
          {lines.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      )}
      {d.state === 'unavailable' && (
        <button type="button" className="mdl-link-btn" onClick={onRetry} disabled={loading}>
          <RotateCcw size={12} aria-hidden="true" /> {TRY_AGAIN}
        </button>
      )}
    </div>
  )
}

/** The open panel with model values. `registry` (GET /api/weather-models) gives each model's credit line. */
export function CompareView({ d, registry, chartHeight }: { d: ModelCompareResponse; registry: readonly WeatherModelInfo[]; chartHeight?: number }) {
  const { variable, table, setVariable, setTable } = useModelCompareUi(
    useShallow((s) => ({ variable: s.variable, table: s.table, setVariable: s.setVariable, setTable: s.setTable })),
  )
  const units = useWorkspace((s) => s.units)
  const tf = useTimeFormatFor(d.time_zone)
  const groups = useMemo(() => modelGroups(d.models), [d.models])
  const series = useMemo(() => chartSeries(d.models, variable, units), [d.models, variable, units])
  const looks = useMemo(() => seriesLooks(series), [series])
  const unit = variableUnit(variable, units)
  const shown = useMemo(() => d.models.filter((m) => m.state === 'ok'), [d.models])
  const credits = useMemo(() => compareCredits(shown, registry), [shown, registry])
  const hours = d.thresholds.sample_hours_utc
  const firstMs = d.t_ms[0] ?? 0
  const lookOf = (id: string): SeriesLook | null => looks[series.findIndex((s) => s.id === id)] ?? null

  return (
    <>
      <div className="mdl-toolbar">
        <Segmented
          value={variable}
          options={VARIABLES.map((v) => ({ value: v, label: VARIABLE_LABEL[v] }))}
          onChange={setVariable}
          size="sm"
          ariaLabel="Weather variable"
          className="mdl-vars mw-seg-fill"
        />
        <button type="button" className="mdl-link-btn" aria-pressed={table} onClick={() => setTable(!table)}>
          {table ? SHOW_CHART : SHOW_TABLE}
        </button>
      </div>
      {table ? (
        <CompareTable d={d} series={series} digits={unit.digits} unitText={unit.unit} variable={variable} />
      ) : (
        <ModelCompareChart t={d.t_ms} series={series} variable={variable} unit={unit} tf={tf} height={chartHeight} />
      )}
      <div className="mdl-legend">
        <LegendGroup title={PHYSICS_GROUP_HEADER} models={[...groups.physics, ...groups.thin]} unavailable={groups.unavailable.filter((m) => m.family === 'physics')} lookOf={lookOf} />
        <LegendGroup
          title={
            <>
              AI model · <TestingTag tag={modelStatusTag('ecmwf_aifs025', 'shadow')!} />
            </>
          }
          models={groups.ai}
          unavailable={groups.unavailable.filter((m) => m.family === 'ai')}
          lookOf={lookOf}
        />
        <p className="mdl-note">
          {LEGEND_BAND}
          {groups.thin.length > 0 && <> {LEGEND_THIN}</>}
        </p>
      </div>
      <p className="mdl-note">{COMPARE_CAPTION}</p>
      <h4 className="mdl-h4">{DAYS_HEADING}</h4>
      <p className="mdl-note">{thresholdsLine(sampleTimesText(hours, d.time_zone, tf.clock, firstMs))}</p>
      <ul className="mdl-days">
        {d.days.map((day) => (
          <li key={day.date} className={`mdl-day is-${dayKind(day)}`}>
            {daySentence(day, d.time_zone, units)}
          </li>
        ))}
      </ul>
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
        {d.fetched_ms != null && <span className="mdl-credit-line">Model values fetched {fmtAt(d.fetched_ms, tf, { zone: true })}</span>}
      </p>
    </>
  )
}

function LegendGroup({
  title,
  models,
  unavailable,
  lookOf,
}: {
  title: ReactNode
  models: CompareModel[]
  unavailable: CompareModel[]
  lookOf: (id: string) => SeriesLook | null
}) {
  if (!models.length && !unavailable.length) return null
  return (
    <div className="mdl-legend-group">
      <p className="mdl-legend-h">{title}</p>
      <ul>
        {models.map((m) => {
          const look = lookOf(m.id)
          return (
            <li key={m.id}>
              {look && <i className={`mdl-sw mdl-sw-${look}`} aria-hidden="true" />}
              <span>{m.label}</span>
              {m.reason && <span className="mdl-legend-note">{m.reason}</span>}
            </li>
          )
        })}
        {unavailable.map((m) => (
          <li key={m.id} className="is-unavailable">
            <i className="mdl-sw mdl-sw-none" aria-hidden="true" />
            <span>{unavailableLine(m)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** The table alternative: rows every 6 hours at the compared hours, a column per drawn series. */
function CompareTable({
  d,
  series,
  digits,
  unitText,
  variable,
}: {
  d: ModelCompareResponse
  series: ChartSeries[]
  digits: number
  unitText: string
  variable: CompareChartVariable
}) {
  const tf = useTimeFormatFor(d.time_zone)
  const rows = useMemo(() => tableRows(d.t_ms, series, d.thresholds.sample_hours_utc, digits), [d, series, digits])
  return (
    <div className="mdl-table-wrap">
      <table className="mdl-table">
        <caption>
          {VARIABLE_LABEL[variable]} ({unitText}). {TABLE_CAPTION}
        </caption>
        <thead>
          <tr>
            <th scope="col">Time</th>
            {series.map((s) => (
              <th key={s.id} scope="col">
                {s.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.tMs}>
              <th scope="row">{fmtAt(r.tMs, tf, { weekday: true })}</th>
              {r.cells.map((c, i) => (
                <td key={series[i].id}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
