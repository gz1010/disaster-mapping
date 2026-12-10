// Words and ids of the page frame (brief 7, PLAN-7 §5.2 and §5.6; ui/page/PageFrame.tsx). Kept apart from the
// components so React's fast refresh keeps working.
import type { Workspace } from '../../state/workspace'

/** The h1's id: the page layer's accessible name (PageHost aria-labelledby). */
export const PAGE_TITLE_ID = 'page-title'

/** The back button's words: where it returns to. Phones show "Back"; its accessible name stays these words. */
export function backLabel(workspace: Workspace): string {
  return workspace === 'forensic' ? 'Back to 3D' : 'Back to the map'
}

/** The back button's short label on phones (44 px tall button, PLAN-7 §5.6). */
export const BACK_SHORT = 'Back'

export const BACK_TIP = 'Close this page (Esc). The view behind it is kept as it was.'
