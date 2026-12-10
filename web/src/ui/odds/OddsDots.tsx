// Odds you can count (brief 7, PLAN-7 §5.5, §5.6 and §6.3; ui-ideas A1): one dot per model run, the runs that reached
// the spot filled in the modeled amber (--m-forecast) on grey rings. No green, no tick mark, no percentage. Exact or
// absent (D12): callers draw it only for an exact count (ui/odds/odds.ts). Mounted in Command's readout (the model line
// and "More about this spot", with the +24 / +48 h stops when the run has count layers) and in Forensic's hover readout;
// never in Public. Phones: 6 px dots with 2 px gaps, 31 in one row, 51 in two (styles/odds.css). Under
// prefers-reduced-motion the dots appear filled at once (no fill transition).
// Words: the visible line is the dots' text ("9 of 31 model runs reached this spot by …", "model runs" a dotted glossary
// term, PLAN-7 §6.5), so the dots themselves are hidden from screen readers; where the line is not shown in full (the
// hover's short line, the model line's zero note) the dots are an image named by the full line. Under the model line
// ('zero') with some runs, the readout's own sentence already says the count, so the dots stay hidden (review R8).
import { useState, type CSSProperties, type ReactNode } from 'react'
import { Term } from '../glossary/Term'
import { fillCopy } from '../shell/floodCopy'
import { columnsFor, dotStates, hoverLine, MAX_PER_ROW, oddsLine, type OddsStop } from './odds'
import { ODDS, RUNS_TERM, RUNS_WORDS } from './oddsCopy'
import '../../styles/odds.css'

export interface OddsDotsProps {
  /** Runs that reached the spot (exact). With `stops`, the chosen stop's count is used instead. */
  k: number
  /** Runs in the ensemble (31, 51). */
  n: number
  /** When the count applies, in words with the zone ("Oct 21, 15:50 PDT"). */
  by?: string
  /** Stops under the dots (+24 h, +48 h, the end last); the end is chosen first. */
  stops?: readonly OddsStop[]
  /** 'md' (Command's readout, 6 px) or 'sm' (Forensic's hover, 4 px). */
  size?: 'md' | 'sm'
  /** The words under the dots: the full line ('line'), the hover's short line ('hover'), or only the zero note when no
   *  run reached the spot ('zero', where the readout's own sentence already gives the count). */
  caption?: 'line' | 'hover' | 'zero'
  className?: string
}

/** A filled odds sentence with "model runs" as the dotted glossary term (PLAN-7 §6.5: `runs-reached`). */
export function RunsText({ text }: { text: string }): ReactNode {
  const i = text.indexOf(RUNS_WORDS)
  if (i < 0) return text
  return (
    <>
      {text.slice(0, i)}
      <Term id={RUNS_TERM}>{RUNS_WORDS}</Term>
      {text.slice(i + RUNS_WORDS.length)}
    </>
  )
}

export function OddsDots({ k, n, by = '', stops, size = 'md', caption = 'line', className }: OddsDotsProps) {
  const endIndex = stops && stops.length ? stops.length - 1 : -1
  const [picked, setPicked] = useState<string | null>(null)
  const stop = stops?.find((s) => s.id === picked) ?? (endIndex >= 0 ? stops?.[endIndex] : undefined)
  const kk = stop ? stop.k : k
  const when = stop ? stop.by : by
  const line = oddsLine(kk, n, when)
  const style = {
    '--odds-cols': columnsFor(n, size === 'sm' ? MAX_PER_ROW.narrow : MAX_PER_ROW.wide),
    '--odds-cols-narrow': columnsFor(n, MAX_PER_ROW.narrow),
  } as CSSProperties
  // the full line visible (or, under the model line, its sentence with the count): the dots are decoration; otherwise
  // they are an image named by the full line
  const decoration = caption === 'line' || (caption === 'zero' && kk > 0)
  return (
    <div className={`odds is-${size}${className ? ` ${className}` : ''}`} data-odds={`${kk}/${n}`}>
      <div className="odds-dots" style={style} {...(decoration ? { 'aria-hidden': true } : { role: 'img', 'aria-label': line })}>
        {dotStates(kk, n).map((on, i) => (
          <span key={i} className={on ? 'odds-dot is-on' : 'odds-dot'} />
        ))}
      </div>
      {stops && stops.length > 1 && (
        <div className="odds-stops" role="group" aria-label={ODDS.stopsLabel}>
          {stops.map((s) => (
            <button
              key={s.id}
              type="button"
              className="odds-stop mw-mono"
              aria-pressed={s === stop}
              data-tip={s.tip}
              aria-label={`${s.label}: ${fillCopy(ODDS.line, { k: s.k, n, time: s.by })}`}
              onClick={() => setPicked(s.id)}
            >
              {s.label}
            </button>
          ))}
        </div>
      )}
      {stops && stops.length === 1 && (
        <p className="odds-stops is-single">
          <span className="odds-stop is-static mw-mono" data-tip={stops[0].tip} tabIndex={0} aria-label={`${stops[0].label}. ${stops[0].tip}`}>
            {stops[0].label}
          </span>
        </p>
      )}
      {caption === 'line' && (
        <p className="odds-line" aria-live={stops && stops.length > 1 ? 'polite' : undefined}>
          <RunsText text={line} />
        </p>
      )}
      {caption === 'hover' && (
        <p className="odds-line" aria-hidden="true">
          {hoverLine(kk, n, when)}
        </p>
      )}
      {caption === 'zero' && kk === 0 && <p className="odds-line is-zero">{ODDS.zeroNote}</p>}
    </div>
  )
}
