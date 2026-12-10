// The data-health panel (brief 7, PLAN-7 §5.3, §5.5, §5.6, §6.6, §7.8 M2; D10: a panel, not a page): one row per source
// the open view uses, with its kind, last check, the age of its newest data, the next check, its state in words and a
// link to the source's page. Opened from the "More" menu (ui/menu/DataHealthItem.tsx, useAppMenu panel 'data-health');
// mounted once in App.tsx (inside #root, so a full page opened over the app makes it inert, and it closes then).
//   - Wide screens: a right sheet, 400 px, over the map's right edge; non-modal (the map stays usable). Esc or the
//     close button closes it.
//   - Phones (NARROW_QUERY): a bottom sheet over a dimmed backdrop, modal: Tab and Shift+Tab stay inside; Esc, the close
//     button or a tap on the backdrop close it.
//   - Both carry the `.popover` class, so the app's own Esc handlers (drawers, fire card) and its rotation keys stand
//     down while it is open; Esc leaves an open popover above it (a layer card) to close first.
//   - Focus: the title on open; on close, back to where it came from (the "More" button).
//   - The rows are a table (column headers for screen readers), drawn as one small block per source. State words, never
//     green; amber for Stale and Could not be reached. Public hides the Model rows and says so (D17).
//   - Motion: the sheet slides in only when the reader has not asked for reduced motion; requests show the static word
//     "Checking…", never a spinner (PLAN-7 §5.6).
import { X } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useMemo, useRef, type KeyboardEvent as ReactKeyboardEvent, type RefObject } from 'react'
import { zoneLine, type TimeFmt } from '../../lib/time'
import { usePage } from '../../state/page'
import { useZoneSource } from '../../state/timeZone'
import { useAppMenu } from '../menu/appMenuState'
import { OPENER_FALLBACK, restoreFocus, trapTab } from '../page/focus'
import { NARROW_QUERY, useMediaQuery } from '../shell/hooks'
import { CHECKING, CLOSE_PANEL, COLUMNS, GROUPS, linkName, PANEL_SUBTITLE, PANEL_TITLE, PUBLIC_FOOTNOTE, UNKNOWN } from './healthCopy'
import { groupRows, healthCells, healthRows, type HealthCell, type HealthGroup, type HealthRow } from './healthModel'
import { useHealthInput } from './useHealthInput'
import '../../styles/health.css'

export function DataHealthPanel() {
  const open = useAppMenu((s) => s.panel === 'data-health')
  if (!open) return null
  return <OpenPanel />
}

function OpenPanel() {
  const close = useAppMenu((s) => s.closePanel)
  const narrow = useMediaQuery(NARROW_QUERY)
  const { input, checking } = useHealthInput(true)
  const rows = useMemo(() => healthRows(input), [input])
  const groups = useMemo(() => groupRows(rows), [rows])
  const whose = useZoneSource()
  const titleId = useId()
  const boxRef = useRef<HTMLDivElement | null>(null)
  const titleRef = useRef<HTMLHeadingElement | null>(null)

  // a full page opened over the app (the glossary, the Scorecard): the panel closes under it
  const pageOpen = usePage((s) => s.page != null)
  useEffect(() => {
    if (pageOpen) close()
  }, [pageOpen, close])

  usePanelFocus(boxRef, titleRef)
  usePanelEscape(boxRef, close)

  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!narrow || e.key !== 'Tab' || e.ctrlKey || e.metaKey || e.altKey) return
    e.preventDefault()
    if (boxRef.current) trapTab(boxRef.current, e.shiftKey)
  }

  const body = (
    <div
      ref={boxRef}
      className={`popover dh-panel ${narrow ? 'is-sheet' : 'is-side'}`}
      role="dialog"
      aria-modal={narrow ? 'true' : 'false'}
      aria-labelledby={titleId}
      data-health-panel=""
      onKeyDown={onKeyDown}
    >
      {narrow && <span className="dh-handle" aria-hidden="true" />}
      <header className="dh-head">
        <h2 className="dh-title" id={titleId} ref={titleRef} tabIndex={-1}>
          {PANEL_TITLE}
        </h2>
        <button type="button" className="dh-close" aria-label={`${CLOSE_PANEL}: ${PANEL_TITLE}`} data-tip={`${CLOSE_PANEL} (Esc)`} onClick={close}>
          <X size={15} aria-hidden="true" />
        </button>
      </header>
      <div className="dh-scroll">
        <p className="dh-sub">{PANEL_SUBTITLE}</p>
        <p className="dh-zone">
          {zoneLine(input.tf, input.nowMs, whose)}
          {checking && <span className="dh-checking"> · {CHECKING}</span>}
        </p>
        {groups.map((g) => (
          <HealthTable key={g.group} group={g.group} rows={g.rows} nowMs={input.nowMs} tf={input.tf} />
        ))}
        {input.view === 'public' && <p className="dh-foot">{PUBLIC_FOOTNOTE}</p>}
      </div>
    </div>
  )
  if (!narrow) return body
  return (
    <div className="dh-sheet-layer">
      <div className="dh-backdrop" aria-hidden="true" onClick={close} />
      {body}
    </div>
  )
}

function HealthTable({ group, rows, nowMs, tf }: { group: HealthGroup; rows: HealthRow[]; nowMs: number; tf: TimeFmt }) {
  return (
    <table className="dh-table" role="table" data-health-group={group}>
      <caption className="dh-group">{GROUPS[group]}</caption>
      <thead className="dh-sr" role="rowgroup">
        <tr role="row">
          <th scope="col" role="columnheader">{COLUMNS.source}</th>
          <th scope="col" role="columnheader">{COLUMNS.checked}</th>
          <th scope="col" role="columnheader">{COLUMNS.newest}</th>
          <th scope="col" role="columnheader">{COLUMNS.next}</th>
          <th scope="col" role="columnheader">{COLUMNS.state}</th>
          <th scope="col" role="columnheader">{COLUMNS.link}</th>
        </tr>
      </thead>
      <tbody role="rowgroup">
        {rows.map((r) => (
          <HealthRowView key={r.id} row={r} nowMs={nowMs} tf={tf} />
        ))}
      </tbody>
    </table>
  )
}

function TimeCell({ label, cell, cls }: { label: string; cell: HealthCell; cls: string }) {
  return (
    <td role="cell" className={`dh-cell ${cls}${cell.text === UNKNOWN ? ' is-unknown' : ''}`}>
      <span className="dh-label" aria-hidden="true">
        {label}
      </span>
      <span className="dh-time">{cell.text}</span>
      {cell.sub && <span className="dh-age">{cell.sub}</span>}
    </td>
  )
}

function HealthRowView({ row, nowMs, tf }: { row: HealthRow; nowMs: number; tf: TimeFmt }) {
  const c = healthCells(row, nowMs, tf)
  return (
    <tr role="row" className={`dh-row is-${row.state}${c.warn ? ' is-warn' : ''}${row.link ? '' : ' no-link'}`} data-health-row={row.id} data-kind={row.kind}>
      <th scope="row" role="rowheader" className="dh-src">
        <span className="dh-name">{row.source}</span>
        <span className="dh-kind">{c.kindWord}</span>
        {row.detail && <span className="dh-detail">{row.detail}</span>}
        {c.note && <span className="dh-note">{c.note}</span>}
      </th>
      <TimeCell label={COLUMNS.checked} cell={c.checked} cls="dh-checked" />
      <TimeCell label={COLUMNS.newest} cell={c.newest} cls="dh-newest" />
      <TimeCell label={COLUMNS.next} cell={c.next} cls="dh-next" />
      <td role="cell" className="dh-cell dh-state">
        <span className="dh-state-word">{c.stateWord}</span>
      </td>
      {row.link ? (
        <td role="cell" className="dh-cell dh-link">
          <a href={row.link.href} target="_blank" rel="noopener noreferrer" aria-label={linkName(row.source, row.link.label)}>
            {row.link.label} ›
          </a>
        </td>
      ) : (
        // No link (a fixture bundle, or a source with no public page): the cell stays for screen readers, hidden on screen.
        <td role="cell" className="dh-cell dh-link dh-sr">
          {COLUMNS.link}: {UNKNOWN}
        </td>
      )}
    </tr>
  )
}

/** The title takes focus when the panel opens (a frame later, once it is shown); on close, focus goes back to where it
 *  was (the "More" button, which the menu focused before opening the panel) when it was inside the panel or nowhere. */
function usePanelFocus(boxRef: RefObject<HTMLElement | null>, titleRef: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const box = boxRef.current
    const opener = (document.activeElement as HTMLElement | null) ?? null
    const raf = requestAnimationFrame(() => titleRef.current?.focus({ preventScroll: true }))
    return () => {
      cancelAnimationFrame(raf)
      const a = document.activeElement
      if (a != null && a !== document.body && !(box?.contains(a) ?? false)) return
      if (!restoreFocus(opener && opener !== document.body ? opener : null)) restoreFocus(document.querySelector<HTMLElement>(OPENER_FALLBACK))
    }
    // the refs are stable RefObjects; this runs once per opening
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
}

/** Esc closes the panel, unless another popover is open above it (a layer card, a menu): that one closes first. */
function usePanelEscape(boxRef: RefObject<HTMLElement | null>, close: () => void) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return
      const box = boxRef.current
      const other = [...document.querySelectorAll('.popover')].some((el) => el !== box && !(box?.contains(el) ?? false))
      if (other) return
      e.preventDefault()
      close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [boxRef, close])
}
