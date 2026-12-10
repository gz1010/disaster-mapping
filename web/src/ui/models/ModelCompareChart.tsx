// The chart of "Do the weather models agree?" (brief 7, PLAN-7 §6.2, §7.7 M2): one variable at a time, in SVG.
// Each ensemble is a band (10th to 90th percentile of its runs) with its middle run as a line; the physics-based bands
// are solid (GFS in the model amber, ECMWF in grey), the AI model's band is hatched amber with a dashed middle line;
// NOAA's 3 km models (HRRR / RRFS) are thin neutral lines for the hours they cover. No new colours (--chart-forecast
// and greys), no animation (charts draw without transition under every motion setting). Days are marked at local
// midnight in the fire's zone. Hover (or touch) shows every series at that hour under the chart; the table alternative
// (ModelCompare.tsx) holds the same values for keyboard and screen-reader users.
import { area, line } from 'd3-shape'
import { scaleLinear } from 'd3-scale'
import { useId, useMemo, useState, type PointerEvent as RPointerEvent } from 'react'
import { fmtAt, localDayTicks, WEEKDAYS, wallParts, type TimeFmt } from '../../lib/time'
import { useElementSize } from '../hooks'
import { seriesLooks, yDomain, type ChartSeries, type SeriesLook, type VariableUnit } from './compareModel'
import { VARIABLE_LABEL, type CompareChartVariable } from './modelCopy'

const M = { l: 34, r: 8, t: 8, b: 18 }

const fmtTick = (v: number, digits: number) => String(Number(v.toFixed(Math.max(0, digits))))

export function ModelCompareChart({
  t,
  series,
  variable,
  unit,
  tf,
  height = 190,
}: {
  t: readonly number[]
  series: readonly ChartSeries[]
  variable: CompareChartVariable
  unit: VariableUnit
  /** The fire's zone and the viewer's clock. */
  tf: TimeFmt
  height?: number
}) {
  const [ref, { width }] = useElementSize<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const hatchId = `mdl-hatch-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  const looks = useMemo(() => seriesLooks(series), [series])
  const w = Math.max(width, 120)
  // phones and narrow panels: 180 px (PLAN-7 §5.6)
  const h = width > 0 && width < 560 ? Math.min(height, 180) : height
  const t0 = t[0] ?? 0
  const t1 = t[t.length - 1] ?? t0 + 1
  const x = useMemo(() => scaleLinear().domain([t0, t1]).range([M.l, w - M.r]), [t0, t1, w])
  const y = useMemo(() => scaleLinear().domain(yDomain(series, variable)).range([h - M.b, M.t]).nice(4), [series, variable, h])
  const yTicks = y.ticks(4)

  const days = useMemo(() => {
    const mids = localDayTicks(t0, t1, tf.tz)
    const edges = [t0, ...mids.filter((m) => m > t0 && m < t1), t1]
    const out: { start: number; end: number; label: string; short: string }[] = []
    for (let i = 0; i < edges.length - 1; i++) {
      const p = wallParts(edges[i] + 1, tf.tz)
      out.push({ start: edges[i], end: edges[i + 1], label: `${WEEKDAYS[p.weekday]} ${p.day}`, short: WEEKDAYS[p.weekday] })
    }
    return out
  }, [t0, t1, tf.tz])

  const paths = useMemo(() => {
    const xi = (i: number) => x(t[i])
    return series.map((s) => {
      const band =
        s.kind === 'band'
          ? (area<number>()
              .defined((i) => s.p10[i] != null && s.p90[i] != null)
              .x(xi)
              .y0((i) => y(s.p10[i] as number))
              .y1((i) => y(s.p90[i] as number))(t.map((_, i) => i)) ?? '')
          : ''
      const mid =
        line<number>()
          .defined((i) => s.p50[i] != null)
          .x(xi)
          .y((i) => y(s.p50[i] as number))(t.map((_, i) => i)) ?? ''
      return { band, mid }
    })
  }, [series, t, x, y])

  const onMove = (e: RPointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const ms = x.invert(e.clientX - r.left)
    let best = 0
    for (let i = 1; i < t.length; i++) if (Math.abs(t[i] - ms) < Math.abs(t[best] - ms)) best = i
    setHover(best)
  }

  const label = `${VARIABLE_LABEL[variable]} (${unit.unit}) at the fire from ${series.length} weather models over the next ${Math.round((t1 - t0) / 86_400_000)} days`
  return (
    <div className="mdl-chart" ref={ref}>
      {width > 0 && (
        <svg width={w} height={h} role="img" aria-label={label} onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)}>
          <defs>
            <pattern id={hatchId} patternUnits="userSpaceOnUse" width="5" height="5" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="5" className="mdl-hatch-line" />
            </pattern>
          </defs>
          {/* days: alternate light shading, a line at each local midnight, the day's name centred in its span */}
          <g className="ax ax-x">
            {days.map((d, i) => {
              const a = x(d.start)
              const b = x(d.end)
              const span = b - a
              const text = span >= 38 ? d.label : span >= 20 ? d.short : ''
              return (
                <g key={d.start}>
                  {i % 2 === 1 && <rect className="mdl-day-shade" x={a} y={M.t} width={span} height={h - M.b - M.t} />}
                  {i > 0 && <line className="grid" x1={a} x2={a} y1={M.t} y2={h - M.b} />}
                  {text && (
                    <text x={a + span / 2} y={h - 5} textAnchor="middle">
                      {text}
                    </text>
                  )}
                </g>
              )
            })}
          </g>
          <g className="ax ax-y">
            {yTicks.map((v) => (
              <g key={v} transform={`translate(0,${y(v)})`}>
                <line x1={M.l} x2={w - M.r} className="grid" />
                <text x={M.l - 5} dy="0.32em" textAnchor="end">
                  {fmtTick(v, unit.digits)}
                </text>
              </g>
            ))}
          </g>
          {/* bands under every line; the AI band hatched */}
          {series.map((s, i) =>
            paths[i].band ? (
              <path key={`b-${s.id}`} d={paths[i].band} className={`mdl-band mdl-band-${looks[i]}`} fill={looks[i] === 'ai' ? `url(#${hatchId})` : undefined} />
            ) : null,
          )}
          {/* thin lines first, then the middle runs, the AI dashed line on top */}
          {[...series.keys()]
            .sort((a, b) => order(looks[a]) - order(looks[b]))
            .map((i) => (
              <path key={`l-${series[i].id}`} d={paths[i].mid} className={`mdl-line mdl-line-${looks[i]}`} />
            ))}
          <text x={M.l + 2} y={M.t + 9} className="mdl-unit">
            {unit.unit}
          </text>
          {hover != null && (
            <g className="mdl-hover">
              <line x1={x(t[hover])} x2={x(t[hover])} y1={M.t} y2={h - M.b} />
              {series.map((s, i) =>
                s.p50[hover] != null ? <circle key={s.id} cx={x(t[hover])} cy={y(s.p50[hover] as number)} r={2.6} className={`mdl-dot mdl-dot-${looks[i]}`} /> : null,
              )}
            </g>
          )}
        </svg>
      )}
      <p className="mdl-readout" aria-hidden="true">
        {hover != null ? <HoverLine t={t[hover]} i={hover} series={series} unit={unit} tf={tf} /> : 'Point at or touch the chart to read every model at that hour.'}
      </p>
    </div>
  )
}

const order = (l: SeriesLook) => (l === 'thin' ? 0 : l === 'ai' ? 2 : 1)

function HoverLine({ t, i, series, unit, tf }: { t: number; i: number; series: readonly ChartSeries[]; unit: VariableUnit; tf: TimeFmt }) {
  const f = (v: number | null) => (v == null ? '—' : v.toFixed(unit.digits))
  return (
    <>
      <strong>{fmtAt(t, tf, { weekday: true, zone: true })}</strong>
      {series.map((s) => {
        const mid = s.p50[i]
        if (mid == null) return null
        const range = s.kind === 'band' && s.p10[i] != null && s.p90[i] != null ? ` (${f(s.p10[i])}–${f(s.p90[i])})` : ''
        return (
          <span key={s.id}>
            {' · '}
            {s.label} {f(mid)}
            {range}
          </span>
        )
      })}{' '}
      {unit.unit}
    </>
  )
}
