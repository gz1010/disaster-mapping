// A "More" menu item (brief 7, PLAN-7 §5.3 slot): "Copy link to this view" (sub-line "Opens this event, place, time and layers").
// Stub by web-foundations: it renders nothing, and the menu leaves no gap. web-odds-links fills it.
// Call onDone() after acting: it closes the menu and puts focus back on the menu's button (a page opened from the item
// returns focus there when it closes). Styles: styles/appmenu.css (.app-menu-item with -icon, -text, -label, -sub).
export function ShareItem({ onDone }: { onDone: () => void }) {
  void onDone
  return null
}
