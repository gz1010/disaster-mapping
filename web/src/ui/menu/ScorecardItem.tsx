// A "More" menu item (brief 7, PLAN-7 §5.3 slot): "How forecasts did (scorecard)", opening ?page=scorecard; nothing in Public.
// Stub by web-foundations: it renders nothing, and the menu leaves no gap. web-scorecard fills it.
// Call onDone() after acting: it closes the menu and puts focus back on the menu's button (a page opened from the item
// returns focus there when it closes). Styles: styles/appmenu.css (.app-menu-item with -icon, -text, -label, -sub).
export function ScorecardItem({ onDone }: { onDone: () => void }) {
  void onDone
  return null
}
