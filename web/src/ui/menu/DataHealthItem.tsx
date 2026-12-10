// A "More" menu item (brief 7, PLAN-7 §5.3 slot): "Data sources and freshness", opening the data-health panel (useAppMenu).
// Stub by web-foundations: it renders nothing, and the menu leaves no gap. web-data-health fills it.
// Call onDone() after acting: it closes the menu and puts focus back on the menu's button (a page opened from the item
// returns focus there when it closes). Styles: styles/appmenu.css (.app-menu-item with -icon, -text, -label, -sub).
export function DataHealthItem({ onDone }: { onDone: () => void }) {
  void onDone
  return null
}
