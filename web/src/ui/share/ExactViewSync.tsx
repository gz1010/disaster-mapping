// Applies a shared link's parameters once on start-up (brief 7, PLAN-7 §5.3 and §5.4; critique F8d). Renders nothing.
// Mounted once in App.tsx above both workspaces, so it runs in the map and in Forensic. The link is read when
// share/sharedView.ts loads (before any address-bar sync drops its one-shot parameters); applyExactView then waits, part
// by part, for what each needs (the bundle for the run and time, the flood's steps for `fstep`, the grid for a Forensic
// camera). Once per page: a remount (React's development double effects, an error boundary) never applies it again.
import { useEffect } from 'react'
import { applyExactView, startupView } from '../../share/sharedView'

let applied = false

export function ExactViewSync() {
  useEffect(() => {
    if (applied || !startupView) return
    applied = true
    applyExactView(startupView)
  }, [])
  return null
}
