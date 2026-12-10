// The "More" menu's share item (brief 7, PLAN-7 §5.3 slot and §5.4; ui-ideas E2): "Copy link to this view", sub-line
// "Opens this event, place, time and layers". In every view, Public too (a Public link names no run: D17). onDone()
// first closes the menu and puts focus back on the menu's button; the toast then says what the link holds, or that the
// selected point was left out (a device location or a searched address is never put in a link: D11). Markup and
// styles: styles/appmenu.css (.app-menu-item with -icon, -text, -label, -sub).
import { Link2 } from 'lucide-react'
import { copyExactView } from '../../share/sharedView'
import { SHARE } from '../../share/shareCopy'

export function ShareItem({ onDone }: { onDone: () => void }) {
  return (
    <button
      type="button"
      className="app-menu-item"
      data-menu-item="share"
      onClick={() => {
        onDone()
        void copyExactView()
      }}
    >
      <Link2 size={16} aria-hidden="true" className="app-menu-item-icon" />
      <span className="app-menu-item-text">
        <span className="app-menu-item-label">{SHARE.menuLabel}</span>
        <span className="app-menu-item-sub">{SHARE.menuSub}</span>
      </span>
    </button>
  )
}
