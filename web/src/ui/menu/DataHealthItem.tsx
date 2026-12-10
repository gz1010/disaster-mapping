// The "More" menu's data-health item (brief 7, PLAN-7 §5.3 slot and §6.6): "Data sources and freshness", sub-line "When
// each source was last checked, and how old its data is". It opens the data-health panel (ui/health/DataHealthPanel.tsx,
// useAppMenu panel 'data-health') in every view; Public's panel hides the Model rows. onDone() first closes the menu and
// puts focus back on the menu's button, so the panel returns focus there when it closes. Markup and styles:
// styles/appmenu.css (.app-menu-item with -icon, -text, -label, -sub).
import { Activity } from 'lucide-react'
import { MENU_LABEL, MENU_SUB } from '../health/healthCopy'
import { useAppMenu } from './appMenuState'

export function DataHealthItem({ onDone }: { onDone: () => void }) {
  return (
    <button
      type="button"
      className="app-menu-item"
      data-menu-item="data-health"
      aria-haspopup="dialog"
      onClick={() => {
        onDone()
        useAppMenu.getState().openPanel('data-health')
      }}
    >
      <Activity size={16} aria-hidden="true" className="app-menu-item-icon" />
      <span className="app-menu-item-text">
        <span className="app-menu-item-label">{MENU_LABEL}</span>
        <span className="app-menu-item-sub">{MENU_SUB}</span>
      </span>
    </button>
  )
}
