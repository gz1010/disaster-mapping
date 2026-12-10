// The "Shared view" banner (brief 7, PLAN-7 §5.4 and §6.3): shown when the app opened from a copied link (?shared=).
// where="map": first child of App.tsx's top-centre stack; where="forensic": ForensicWorkspace.tsx puts it at the top of
// the workspace, and it moves into the 3D view's own top-centre stack (beside its error and forecast notices) once that
// is in the page, else it floats below the bar. Each renders only in its own workspace, while the banner is open.
//   live event (or a link to the overview): "Shared view: {time, zone}. Data may have changed since." [Go to now] [Close]
//   past event: "Shared view of a past event at {time, zone}." [Close]
//   below: RUN_GONE / STEP_GONE when the link's run or flood step is no longer kept (share/sharedView.ts).
// {time} is the link's time: the fire's `t`, else the flood step, else when it was made. "Go to now" only shows while
// the linked event is open. A link to an event shows the banner once that event is open and known to be live or past,
// so a past event never first reads "Data may have changed since" while its data load (review R7); a missing event
// closes it. The banner closes with Close, "Go to now", or when another event opens (sharedView.ts).
// role="status" (announced once, politely). Phones: the full width less 16 px each side, wrapping, 44 px buttons; no
// entrance animation under reduced motion (styles/share.css).
import { Link2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { useOpenEvent } from '../../hazards/openEvent'
import { byHazard } from '../../hazards/table'
import { fmtAt } from '../../lib/time'
import { goToNow, isLinkedEvent, useSharedView } from '../../share/sharedView'
import { SHARE } from '../../share/shareCopy'
import { fillCopy } from '../shell/floodCopy'
import { openFloodSummary, useFlood } from '../../state/flood'
import { useStore } from '../../state/store'
import { useTimeFormat } from '../../state/timeZone'
import { useWorkspace } from '../../state/workspace'
import '../../styles/share.css'

/** The 3D view's top-centre stack (inside the scene's root, below its bar), once it is in the page. */
function useForensicSlot(active: boolean): HTMLElement | null {
  const [el, setEl] = useState<HTMLElement | null>(null)
  useEffect(() => {
    if (!active) return
    const find = () => {
      const slot = Array.from(document.querySelectorAll<HTMLElement>('.top-center')).find((n) => !n.closest('.mw')) ?? null
      setEl((cur) => (cur === slot ? cur : slot))
    }
    find()
    // the scene mounts after its data (and remounts when the event changes): watch the page until the banner closes
    const mo = new MutationObserver(find)
    mo.observe(document.body, { childList: true, subtree: true })
    return () => mo.disconnect()
  }, [active])
  return active ? el : null
}

/** The open event's data context, null while it is unknown. */
function useLinkedMode(): 'live' | 'historical' | null {
  const ev = useOpenEvent()
  const fire = useStore((s) => (s.incidentId != null && s.manifest?.id === s.incidentId ? s.mode : null))
  const flood = useFlood((s) => openFloodSummary(s)?.mode ?? null)
  return ev ? byHazard(ev.hazard, { fire, flood }) : null
}

export function SharedViewBanner({ where }: { where: 'map' | 'forensic' }) {
  const workspace = useWorkspace((s) => s.workspace)
  const { view, notes, open } = useSharedView()
  const tf = useTimeFormat()
  const ev = useOpenEvent()
  const mode = useLinkedMode()
  // re-render on the flood's summary (an alias link becomes its canonical flood)
  useFlood((s) => openFloodSummary(s)?.id ?? null)
  const shown = open && view != null && workspace === where
  const slot = useForensicSlot(shown && where === 'forensic')
  if (!shown || !view) return null
  const linkedOpen = view.event != null && ev != null && isLinkedEvent(ev, view.event)
  // review R7: wait for the linked event and its data context before choosing the live or the past wording
  if (view.event != null && (!linkedOpen || mode == null)) return null
  const past = linkedOpen && mode === 'historical'
  const time = fmtAt(view.t ?? view.fstep ?? view.sharedMs, tf, { zone: true, year: 'auto' })
  const text = past ? fillCopy(SHARE.bannerPast, { time }) : fillCopy(SHARE.bannerLive, { time })
  const canGoToNow = linkedOpen && mode === 'live'
  const banner = (
    <div className={`banner banner-info share-banner is-${where}${where === 'forensic' && !slot ? ' is-floating' : ''}`} role="status" aria-label={SHARE.bannerLabel} data-shared-view={past ? 'past' : 'live'}>
      <Link2 size={14} aria-hidden="true" />
      <span className="banner-text share-banner-text">
        <span className="share-banner-line">{text}</span>
        {notes.map((n) => (
          <span key={n} className="share-banner-note" data-note={n}>
            {SHARE[n]}
          </span>
        ))}
      </span>
      <span className="share-banner-actions">
        {canGoToNow && (
          <button type="button" className="share-banner-btn" onClick={goToNow}>
            {SHARE.goToNow}
          </button>
        )}
        <button type="button" className="share-banner-btn" onClick={() => useSharedView.getState().close()}>
          {SHARE.close}
        </button>
      </span>
    </div>
  )
  if (where === 'forensic' && slot) return createPortal(banner, slot)
  return banner
}
