// App shell: two workspaces over one shared state (docs/redesign/CONTRACT.md §2-3, §13; BRIEF §2, §6; BRIEF-2).
//   Public/Command the map-first workspace (default): one MapLibre map with floating chrome. Each region below is a
//                  slot for its owner's component (map, location, official-web) or the shell's own panels.
//   Forensic       today's analytical UI (SPEC 9.4), loaded lazily from ui/shell/ForensicWorkspace.tsx.
// Only the active workspace is mounted, so the inactive one never renders (its WebGL context is released).
// Start-up (brief 2, decision 1; brief 3): no ?incident= opens the national overview of the lower 48 (no incident, no
// default pick, no build); ?incident=<id> opens that fire directly, loading in parallel with the fire lists; an unknown id falls back to the
// overview with a notice. ?t=<epoch ms> sets the time once the bundle is ready. Opening and leaving fires are history
// entries (state/history.ts), so Back returns to the overview. Workspace URL state (?ws=&preset=&persp=&basemap=&units=)
// lives in state/workspace.ts.
// Brief 5 (CONTRACT §16.10): floods beside fires. ?flood=<id> (without ?incident=) opens that flood; ?hazard=flood or a
// flood link loads the flood lists at start (else they load on the first switch to Floods); the fire start-up is
// unchanged. One chrome per event kind and preset (views.ts mapChromeOf): the flood views mount PublicFloodChrome or
// CommandFloodChrome in the same slot, and the map never remounts.
// Each workspace publishes the map / canvas area its chrome leaves free as CSS vars --safe-top/right/bottom/left
// (Forensic from its panels; Public/Command from every [data-chrome] slot via ui/shell/useMapSafeArea.ts, which also
// feeds useWorkspace.safeInsets for MapLibre padding).
import { recordIssuerLabel } from './api/records'
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useOpenEvent } from './hazards/openEvent'
import { byHazard, hazardDef, type Hazard } from './hazards/table'
import { useFlood } from './state/flood'
import { applyTimeWhenReady, floodParam, linkWithBothUrl, useHistorySync } from './state/history'
import { pageOpen } from './state/page'
import { readUrlParams, useFloodPolling, useHotkeys, useLivePolling, usePlayback, useUrlSync } from './state/runtime'
import { useStore } from './state/store'
import { useWorkspace, useWorkspaceUrlSync, type PanelKey } from './state/workspace'
import { Spinner } from './ui/controls'
import { ErrorBanner, ForecastPill, StatusOverlay, Toasts } from './ui/Overlays'
import { DataHealthPanel } from './ui/health/DataHealthPanel'
import { PageHost } from './ui/page/PageHost'
import { ExactViewSync } from './ui/share/ExactViewSync'
import { SharedViewBanner } from './ui/share/SharedViewBanner'
import { TooltipLayer } from './ui/Tooltip'
// Public/Command: the map, its atmosphere and the chromes (brief 4, CONTRACT §15.2)
import { ExtrasSync } from './extras/ExtrasSync'
import { MapAttribution } from './map/MapAttribution'
import { MapAtmosphere } from './map/MapAtmosphere'
import { CommandFireChrome } from './ui/shell/CommandFireChrome'
import { CommandFloodChrome } from './ui/shell/CommandFloodChrome'
import { FLOOD_OVERVIEW } from './ui/shell/floodCopy'
import { buildFailed, needsBuild, openFire } from './ui/shell/fireActions'
import { CREDITS_FOLD_QUERY, NARROW_QUERY, useMediaQuery } from './ui/shell/hooks'
import { MapBoundary } from './ui/shell/MapBoundary'
import { OverviewChrome } from './ui/shell/OverviewChrome'
import { FloodMissingNotice } from './ui/shell/FloodListPanel'
import { MissingFireNotice } from './ui/shell/OverviewPanel'
import { PublicFireChrome } from './ui/shell/PublicFireChrome'
import { PublicFloodChrome } from './ui/shell/PublicFloodChrome'
import { useMapSafeArea } from './ui/shell/useMapSafeArea'
import { usePinAboveSheet } from './ui/shell/usePinAboveSheet'
import { atmosphereEdgesOf, mapChromeOf } from './ui/shell/views'
import './styles/map-tokens.css'
import './styles/map-fallbacks.css'
import './styles/map-layout.css'
import './styles/map-bridge.css'
import './styles/overview.css'
import './extras/extras.css'

const MapView = lazy(() => import('./map/MapView'))
const ForensicWorkspace = lazy(() => import('./ui/shell/ForensicWorkspace'))

/** Started once per page (StrictMode runs effects twice in development). */
let bootstrapped = false

/** The fire lists and the linked fire, in parallel. No link = the national overview: nothing is picked and
 *  nothing is built. Runs before the URL sync effects (declared first), so they start from the linked incident. */
function useBootstrap(): void {
  useEffect(() => {
    if (bootstrapped) return
    bootstrapped = true
    const q = readUrlParams()
    const st = useStore.getState()
    // brief 5: a link with both ?incident= and ?flood= opens the fire and drops `flood` from the address (CONTRACT §16.1)
    const both = linkWithBothUrl(window.location.href)
    if (both) window.history.replaceState(window.history.state, '', both)
    void st.loadCatalog()
    const id = q.incident
    const t = q.t
    // never a build from a link: an unprepared fire shows its "Prepare analysis" notice
    if (id) void st.selectIncident(id, { source: 'link' }).then(() => t != null && applyTimeWhenReady(id, t))
    // brief 5: a flood link (a link with both opens the fire), the flood lists with it
    const flood = floodParam(window.location.search)
    if (flood) void useFlood.getState().openFlood(flood, { source: 'url' })
  }, [])
}

function useDocumentTitle() {
  const fireName = useStore((s) => (s.incidentId != null ? (s.summary?.name ?? null) : null))
  const fireLive = useStore((s) => s.summary?.mode === 'live')
  const floodName = useFlood((s) => (s.floodId != null ? (s.summary?.name ?? null) : null))
  const floodLive = useFlood((s) => s.summary?.mode === 'live')
  const name = fireName ?? floodName
  const live = fireName ? fireLive : floodLive
  useEffect(() => {
    document.title = name ? `${name}${live ? ' · live' : ''} · Disaster Mapping` : FLOOD_OVERVIEW.titleNoEvent
  }, [name, live])
}

/** <html data-workspace data-preset data-perspective>: scopes the map tokens (styles/map-tokens.css). */
function useWorkspaceAttributes() {
  const workspace = useWorkspace((s) => s.workspace)
  const preset = useWorkspace((s) => s.preset)
  const perspective = useWorkspace((s) => s.perspective)
  useLayoutEffect(() => {
    const d = document.documentElement.dataset
    d.workspace = workspace
    d.preset = preset
    d.perspective = perspective
  }, [workspace, preset, perspective])
}

export default function App() {
  const workspace = useWorkspace((s) => s.workspace)
  useBootstrap()
  useHistorySync()
  usePlayback()
  useLivePolling({ aircraft: workspace === 'forensic' })
  useFloodPolling()
  useUrlSync(true)
  useWorkspaceUrlSync(true)
  useHotkeys()
  useDocumentTitle()
  useWorkspaceAttributes()
  return (
    <>
      {/* brief 7: a shared link's parameters, applied once on start-up in either workspace (web-odds-links) */}
      <ExactViewSync />
      {workspace === 'forensic' ? (
        <Suspense
          fallback={
            <div className="app">
              <div className="scene-placeholder">
                <span className="mono muted">
                  <Spinner size={12} /> loading Forensic workspace…
                </span>
              </div>
            </div>
          }
        >
          <ForensicWorkspace />
        </Suspense>
      ) : (
        <MapWorkspace />
      )}
      {/* brief 7: the data-health panel opened from the "More" menu (web-data-health) */}
      <DataHealthPanel />
      {/* brief 7: a full page (?page=) over both workspaces, through a portal on document.body (ui/page/PageHost.tsx) */}
      <PageHost />
    </>
  )
}

const SHEETS: PanelKey[] = ['updates', 'layers', 'analysis']

/** The Analysis drawer belongs to a fire (brief 7: a lookup per hazard instead of a fire-or-flood check). */
const HAS_ANALYSIS_DRAWER: Record<Hazard, boolean> = { fire: true, flood: false }
/** The skip link to the overview's list, per listed hazard. */
const SKIP_TO_LIST: Record<Hazard, string> = { fire: 'Skip to the fire list', flood: FLOOD_OVERVIEW.skipToList }

/** Phones: the updates panel starts closed (it would cover most of the map) and only one bottom sheet is open at a
 *  time. Back on a wide screen, an updates panel closed here for space is reopened. */
function useNarrowSheets(narrow: boolean) {
  const autoClosed = useRef(false)
  useLayoutEffect(() => {
    const ws = useWorkspace.getState()
    if (!narrow) {
      if (autoClosed.current && !ws.panels.updates) ws.setPanel('updates', true)
      autoClosed.current = false
      return
    }
    if (ws.panels.updates) {
      ws.setPanel('updates', false)
      autoClosed.current = true
    }
    for (const k of SHEETS.filter((x) => useWorkspace.getState().panels[x]).slice(1)) ws.setPanel(k, false)
    return useWorkspace.subscribe((s, p) => {
      const opened = SHEETS.find((k) => s.panels[k] && !p.panels[k])
      if (!opened) return
      if (opened === 'updates') autoClosed.current = false
      for (const k of SHEETS) if (k !== opened && s.panels[k]) s.setPanel(k, false)
    })
  }, [narrow])
}

/** Escape closes the most recently opened drawer (Layers, Analysis; on phones also the updates sheet). It leaves
 *  Escape to an open popover (incident picker, menus), to text fields and to an active path drawing. */
function useEscapeClosesDrawers(narrow: boolean) {
  useEffect(() => {
    const order: PanelKey[] = []
    const unsub = useWorkspace.subscribe((s, p) => {
      for (const k of SHEETS) {
        const i = order.indexOf(k)
        if (i >= 0 && s.panels[k] !== p.panels[k]) order.splice(i, 1)
        if (s.panels[k] && !p.panels[k]) order.push(k)
      }
    })
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return
      // an open popover handles its own Escape; so does a profile path being drawn (useHotkeys stops it first) and a
      // full page (brief 7: Esc closes the page, ui/page/PageHost.tsx)
      if (document.querySelector('.popover') || useStore.getState().drawingPath || pageOpen()) return
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return
      const ws = useWorkspace.getState()
      const closable = (k: PanelKey) => ws.panels[k] && (k !== 'updates' || narrow)
      const key = [...order].reverse().find(closable) ?? (['layers', 'analysis', 'updates'] as PanelKey[]).find(closable)
      if (!key) return
      ws.setPanel(key, false)
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      unsub()
      window.removeEventListener('keydown', onKey)
    }
  }, [narrow])
}

/** Escape closes an open fire card first (capture phase, ahead of the drawers' handler). It leaves Escape to an open
 *  popover, to text fields and to a full page. */
function useEscapeClosesFireCard() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return
      // brief 7: never under a full page (this capture handler runs before the page's own Esc)
      if (useWorkspace.getState().fireCardId == null || document.querySelector('.popover') || pageOpen()) return
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return
      useWorkspace.getState().setFireCard(null)
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])
}

/** Keyboard shortcuts past the header and the long updates list (visible on focus). */
function SkipLinks({ overview, listLabel }: { overview: boolean; listLabel: string }) {
  const go = (id: string) => (e: ReactMouseEvent<HTMLAnchorElement>) => {
    e.preventDefault()
    const slot = document.getElementById(id)
    const target = slot?.querySelector<HTMLElement>('input, button, [tabindex]:not([tabindex="-1"]), a[href], select') ?? slot
    target?.focus()
  }
  return (
    <nav className="mw-skip" aria-label="Skip links">
      <a href="#mw-search" onClick={go('mw-search')}>
        Skip to search
      </a>
      {overview ? (
        <a href="#mw-updates" onClick={go('mw-updates')}>
          {listLabel}
        </a>
      ) : (
        <a href="#mw-timeline" onClick={go('mw-timeline')}>
          Skip to timeline
        </a>
      )}
      <a href="#mw-map" onClick={go('mw-map')}>
        Skip to map
      </a>
    </nav>
  )
}

/** The map credits. Phones (brief 2 C-R2): folded with the research note into one line, behind a labelled "© Credits"
 *  toggle that opens the full credits above the bottom row (like MapLibre's compact attribution on narrow maps).
 *  `fold` (brief 4 review DF-11, decision i-9): the same fold on wider screens, Command in a fire below 1280 px, where
 *  the credits would wrap to five lines and push the readout's rows off screen. Every credit text is kept. */
function CreditsFooter({ narrow, fold = narrow }: { narrow: boolean; fold?: boolean }) {
  const [open, setOpen] = useState(false)
  const folded = fold && !open
  return (
    <footer className={`mw-footer${narrow ? ' is-narrow' : ''}${fold ? ' is-fold' : ''}${open ? ' is-open' : ''}`}>
      {fold && (
        <button type="button" className="mw-credits-toggle" aria-expanded={open} aria-controls="mw-credits" data-chrome="credits-toggle" onClick={() => setOpen((o) => !o)}>
          © Credits
        </button>
      )}
      <div className="mw-footer-attrib" id="mw-credits" data-chrome="credits" hidden={folded}>
        <MapAttribution />
      </div>
    </footer>
  )
}

/** An open fire without Disaster Mapping's analysis: a short notice (top centre) instead of a card over the map. */
function useNotPrepared(): { name: string; failed: boolean } | null {
  const s = useStore(
    useShallow((st) => ({
      id: st.incidentId,
      name: st.summary?.name ?? null,
      hasSummary: st.summary != null,
      manifest: st.manifest,
      summary: st.summary,
      job: st.job,
      loading: st.incidentLoading,
      error: st.incidentError,
    })),
  )
  if (!s.id || !s.hasSummary || s.loading || s.error) return null
  if (!needsBuild(s)) return null
  return { name: s.name ?? 'this fire', failed: buildFailed(s) }
}

function NotPreparedNotice({ name, failed }: { name: string; failed: boolean }) {
  const id = useStore((s) => s.incidentId)
  const issuer = useStore((s) => (s.summary && s.summary.id === s.incidentId ? recordIssuerLabel(s.summary) : null))
  if (!id) return null
  return (
    <div className="banner banner-info mw-notprepared" role="status">
      <span className="banner-text">
        {failed ? `The last preparation of the ${name} analysis failed.` : `Disaster Mapping has not prepared an analysis of the ${name} yet.`} The map shows{' '}
        {issuer ? `${issuer}'s` : "the agency's"} reported location and official information.
      </span>
      <button type="button" className="btn btn-sm btn-gold" onClick={() => void openFire(id, 'prepare')}>
        {failed ? 'Prepare again (1-3 min)' : 'Prepare analysis (1-3 min)'}
      </button>
    </div>
  )
}

/** The 2 px loading line along the top edge while an incident or the fire lists load (brief 5: or the open flood). */
function LoadingLine() {
  const fire = useStore((s) => s.incidentLoading || s.catalog.loading)
  const flood = useFlood((s) => s.detailLoading)
  const loading = fire || flood
  return <span className={`mw-hdr-loading ${loading ? 'is-on' : ''}`} aria-hidden="true" />
}

/** Public/Command: the map-first layout (styles/map-layout.css documents the regions). One map mount, its atmosphere,
 *  the credits, status overlays, banners, toasts and tooltips stay here; exactly one chrome floats over the map
 *  (brief 4, CONTRACT §15.2): OverviewChrome (no fire, both presets), PublicFireChrome or CommandFireChrome. Switching
 *  preset or opening a fire swaps the chrome and never remounts the map. The root's data-view names the chrome. */
function MapWorkspace() {
  const root = useRef<HTMLDivElement | null>(null)
  const panels = useWorkspace((s) => s.panels)
  const preset = useWorkspace((s) => s.preset)
  const hasSelection = useWorkspace((s) => s.selection != null)
  const hasFireCard = useWorkspace((s) => s.fireCardId != null)
  const hazard = useWorkspace((s) => s.hazard)
  const event = useOpenEvent()?.hazard ?? null
  const overview = event == null
  const collapsed = useStore((s) => s.panelsCollapsed)
  const narrow = useMediaQuery(NARROW_QUERY)
  const midWidth = useMediaQuery(CREDITS_FOLD_QUERY)
  const notPrepared = useNotPrepared()
  const chrome = mapChromeOf(event, preset)
  useNarrowSheets(narrow)
  useEscapeClosesDrawers(narrow)
  useEscapeClosesFireCard()
  usePinAboveSheet(narrow)
  useMapSafeArea(root, [panels.updates, panels.analysis, panels.layers, preset, hasSelection, hasFireCard, overview, collapsed, narrow, chrome])
  const sheetOpen = narrow && SHEETS.some((k) => panels[k])
  const cls = [
    'mw',
    overview && 'is-overview',
    collapsed && 'is-collapsed',
    panels.updates && 'has-updates',
    panels.analysis && event != null && byHazard(event, HAS_ANALYSIS_DRAWER) && 'has-drawer',
    panels.layers && 'has-layers',
    hasSelection && 'has-selection',
    hasFireCard && 'has-firecard',
    sheetOpen && 'has-sheet',
  ]
  const credits = <CreditsFooter narrow={narrow} fold={narrow || ((chrome === 'command-fire' || chrome === 'command-flood') && midWidth)} />
  return (
    <div className={cls.filter(Boolean).join(' ')} ref={root} data-view={chrome}>
      <SkipLinks overview={overview} listLabel={byHazard(hazard, SKIP_TO_LIST)} />
      <ExtrasSync />
      {chrome === 'overview' ? (
        <OverviewChrome credits={credits} />
      ) : chrome === 'command-fire' ? (
        <CommandFireChrome credits={credits} />
      ) : chrome === 'public-flood' ? (
        <PublicFloodChrome credits={credits} />
      ) : chrome === 'command-flood' ? (
        <CommandFloodChrome credits={credits} />
      ) : (
        <PublicFireChrome credits={credits} />
      )}
      {/* the map is drawn underneath (z-index) but comes after the chrome in the tab order */}
      <main className="mw-map" id="mw-map" aria-label={hazardDef(hazard).mapLabel}>
        <MapBoundary>
          <Suspense
            fallback={
              <div className="mw-map-loading">
                <Spinner size={14} /> Loading map…
              </div>
            }
          >
            <MapView />
          </Suspense>
        </MapBoundary>
      </main>
      {/* between the map and the chrome: vignette and per-view edge gradients (H2c) */}
      <MapAtmosphere edges={atmosphereEdgesOf(chrome)} />
      <LoadingLine />
      {/* the overview panel shows the lists' loading / error / empty states; an unprepared fire gets a short notice */}
      {event != null && !notPrepared && byHazard(event, { fire: <StatusOverlay />, flood: null })}
      <div className="top-center">
        <SharedViewBanner where="map" />
        <MissingFireNotice />
        <FloodMissingNotice />
        <ErrorBanner />
        {notPrepared && <NotPreparedNotice name={notPrepared.name} failed={notPrepared.failed} />}
        <ForecastPill />
      </div>
      <Toasts />
      <TooltipLayer />
    </div>
  )
}
