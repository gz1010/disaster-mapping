// The "More" menu (brief 7, PLAN-7 §5.3 and §5.5): one round button (lucide Info) at the right end of every top bar
// (the five map chromes, Forensic's fire and flood headers, and Forensic's "open an event first" page), opening the
// shared Popover with four items, each from its own slot file:
//   ShareItem       "Copy link to this view"             web-odds-links
//   GlossaryItem    "Words explained (glossary)"          web-glossary-cards
//   ScorecardItem   "How forecasts did (scorecard)"       web-scorecard (nothing in Public)
//   DataHealthItem  "Data sources and freshness"          web-data-health
// An item that renders nothing leaves no gap; with no item at all the menu says so. Each item calls onDone() after
// acting: the menu closes and focus goes back to its button. Phones: an icon-only 40 x 40 px button (44 px where the
// view grows every bar button, styles/view-public.css) and a popover at most 100vw - 32 px wide. Styles:
// styles/appmenu.css. The button carries data-app-menu-trigger: focus returns to it when a page opened from the menu
// closes (ui/page/PageHost.tsx).
import { Info } from 'lucide-react'
import { useRef, useState } from 'react'
import { Popover } from '../controls'
import { IconPill } from '../shell/TopBar'
import { DataHealthItem } from './DataHealthItem'
import { GlossaryItem } from './GlossaryItem'
import { ScorecardItem } from './ScorecardItem'
import { ShareItem } from './ShareItem'
import '../../styles/appmenu.css'

export const APP_MENU_LABEL = 'More: words, records, sources and links'
export const APP_MENU_TIP = 'Words explained, how forecasts did, data sources and freshness, and a link to this view'
export const APP_MENU_EMPTY = 'Nothing to show here yet.'

export function AppMenu({ className }: { className?: string }) {
  const [open, setOpen] = useState(false)
  const anchor = useRef<HTMLButtonElement | null>(null)
  const done = () => {
    setOpen(false)
    anchor.current?.focus({ preventScroll: true })
  }
  return (
    <>
      <IconPill
        ref={anchor}
        icon={<Info size={16} aria-hidden="true" />}
        label={APP_MENU_LABEL}
        tip={APP_MENU_TIP}
        expanded={open}
        aria-haspopup="dialog"
        className={`app-menu-btn${className ? ` ${className}` : ''}`}
        data-app-menu-trigger=""
        onClick={() => setOpen((o) => !o)}
      />
      <Popover anchor={anchor} open={open} onClose={() => setOpen(false)} placement="bottom-end" className="app-menu-pop" label="More">
        <div className="app-menu">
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
