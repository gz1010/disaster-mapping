// The "More" menu (brief 7, PLAN-7 §5.3 and §5.5): one round button (lucide Info) at the right end of every top bar
// (the five map chromes, Forensic's fire and flood headers, and Forensic's "open an event first" page), opening the
// shared Popover with four items, each from its own slot file:
//   ShareItem       "Copy link to this view"             web-odds-links
//   GlossaryItem    "Words explained (glossary)"          web-glossary-cards
//   ScorecardItem   "How forecasts did (scorecard)"       web-scorecard (nothing in Public)
//   DataHealthItem  "Data sources and freshness"          web-data-health
// An item that renders nothing leaves no gap; with no item at all the menu says so. Each item calls onDone() after
// acting: the menu closes and focus goes back to its button. Keyboard (review R5, appMenuState.ts): opening the menu
// moves focus to its first item (else to the menu box), Esc closes it with focus back on the button, and Tab reads the
// menu as if it came right after its button (Shift+Tab out goes back to the button, Tab out goes on to the next
// control; both close the menu). The tip lists what the view's menu holds: Public has no scorecard (D9, review R7). Phones: an
// icon-only 40 x 40 px button (44 px where the view grows every bar button, styles/view-public.css; in Forensic's fire
// bar the bar's own 34 px tool size, review R4) and a popover at most 100vw - 32 px wide. Styles: styles/appmenu.css.
// The button carries data-app-menu-trigger: focus returns to it when a page opened from the menu closes
// (ui/page/PageHost.tsx).
import { Info } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { useWorkspace } from '../../state/workspace'
import { Popover } from '../controls'
import { focusables } from '../page/focus'
import { IconPill } from '../shell/TopBar'
import { closesOnFocusOut, menuFocusTarget, menuTabExit, nextOutside, returnFocusOnClose } from './appMenuState'
import { DataHealthItem } from './DataHealthItem'
import { GlossaryItem } from './GlossaryItem'
import { ScorecardItem } from './ScorecardItem'
import { ShareItem } from './ShareItem'
import '../../styles/appmenu.css'

export const APP_MENU_LABEL = 'More: words, records, sources and links'
export const APP_MENU_TIP = 'Words explained, how forecasts did, data sources and freshness, and a link to this view'
/** Public's tip: its menu has no scorecard (D9, PLAN-7 §5.5; review R7). */
export const APP_MENU_TIP_PUBLIC = 'Words explained, data sources and freshness, and a link to this view'
export const APP_MENU_EMPTY = 'Nothing to show here yet.'

export function AppMenu({ className }: { className?: string }) {
  const [open, setOpen] = useState(false)
  const anchor = useRef<HTMLButtonElement | null>(null)
  const menu = useRef<HTMLDivElement | null>(null)
  const publicView = useWorkspace((s) => s.workspace === 'map' && s.preset === 'public')
  const done = () => {
    setOpen(false)
    anchor.current?.focus({ preventScroll: true })
  }
  // Esc or a press outside: focus back on the button only when it was in the menu
  const close = () => {
    const back = typeof document !== 'undefined' && returnFocusOnClose(menu.current, document.activeElement)
    setOpen(false)
    if (back) anchor.current?.focus({ preventScroll: true })
  }
  // Tab at the menu's edges: as if the menu came right after its button (it is a popover at the end of the page)
  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const box = menu.current
    if (e.key !== 'Tab' || e.altKey || e.ctrlKey || e.metaKey || !box) return
    const exit = menuTabExit(focusables(box), document.activeElement as HTMLElement | null, e.shiftKey)
    if (!exit) return
    e.preventDefault()
    const button = anchor.current
    const next = exit === 'after' ? nextOutside(focusables(document.body), button, (el) => box.contains(el)) : null
    const target = next ?? button
    setOpen(false)
    target?.focus({ preventScroll: true })
  }
  useEffect(() => {
    if (!open) return
    // on the next frame: the popover stays hidden until it has placed itself, and a hidden control cannot take focus
    const id = requestAnimationFrame(() => menuFocusTarget(menu.current, focusables)?.focus({ preventScroll: true }))
    return () => cancelAnimationFrame(id)
  }, [open])
  return (
    <>
      <IconPill
        ref={anchor}
        icon={<Info size={16} aria-hidden="true" />}
        label={APP_MENU_LABEL}
        tip={publicView ? APP_MENU_TIP_PUBLIC : APP_MENU_TIP}
        expanded={open}
        aria-haspopup="dialog"
        className={`app-menu-btn${className ? ` ${className}` : ''}`}
        data-app-menu-trigger=""
        onClick={() => setOpen((o) => !o)}
      />
      <Popover anchor={anchor} open={open} onClose={close} placement="bottom-end" className="app-menu-pop" label="More">
        <div
          className="app-menu"
          ref={menu}
          tabIndex={-1}
          onKeyDown={onKeyDown}
          onBlur={(e) => {
            if (closesOnFocusOut(menu.current, anchor.current, e.relatedTarget)) setOpen(false)
          }}
        >
          <div className="app-menu-items">
            <ShareItem onDone={done} />
            <GlossaryItem onDone={done} />
            <ScorecardItem onDone={done} />
            <DataHealthItem onDone={done} />
          </div>
          <p className="app-menu-empty">{APP_MENU_EMPTY}</p>
        </div>
      </Popover>
    </>
  )
}
