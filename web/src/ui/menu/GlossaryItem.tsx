// The "More" menu's glossary item (brief 7, PLAN-7 §5.3 slot and §6.5): "Words explained (glossary)", sub-line "About
// 60 words, from perimeter to ensemble". It opens ?page=glossary in every view (Public too, without the model-only
// words: D17). onDone() first closes the menu and puts focus back on the menu's button, so the page returns focus there
// when it closes. Markup and styles: styles/appmenu.css (.app-menu-item with -icon, -text, -label, -sub).
import { BookOpen } from 'lucide-react'
import { openPage } from '../../state/page'
import { MENU_LABEL, MENU_SUB } from '../glossary/glossaryCopy'

export function GlossaryItem({ onDone }: { onDone: () => void }) {
  return (
    <button
      type="button"
      className="app-menu-item"
      data-menu-item="glossary"
      onClick={() => {
        onDone()
        openPage('glossary')
      }}
    >
      <BookOpen size={16} aria-hidden="true" className="app-menu-item-icon" />
      <span className="app-menu-item-text">
        <span className="app-menu-item-label">{MENU_LABEL}</span>
        <span className="app-menu-item-sub">{MENU_SUB}</span>
      </span>
    </button>
  )
}
