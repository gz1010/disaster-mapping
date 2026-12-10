// HTML overlays of the 3D view (SPEC 9.3): compass (rotates with the view bearing; click resets north), scale bar,
// 2D/3D toggle, exaggeration, quality, DOF, frame-fire and fullscreen controls, the probe readout near the cursor
// (hybrid / parametric), the low-FPS quality suggestion and a loading veil. Dark glass, positioned inside the canvas
// area not covered by app chrome (CSS --safe-*), which is also measured into sceneStore.viewInsets for the camera.
// Brief 4 (H5, ForensicView.dc.html; decision f): grey glass; the compass is the screen's 60 px dial with an orange
// north needle and "000° · 29°" under it; drag it around its centre to turn the view (ui/useCompassDrag.ts; a click is
// still north up, ← → on it turn 15°), with ⟲ ⟳ buttons beside it. The view dock: scale, 2D / 3D in the accent, the
// exaggeration and quality as "1.5× ▾" / "High ▾" (the same selects), depth of field, frame fire, full screen.
// Brief 5 (PLAN-5 §4.7): with a flood open the probe readout shows what each flood layer says at the cursor
// (scene/flood/floodProbe.ts: NWS products, satellite pass, NWS forecast area, FEMA / category map / model when switched
// on, NOTHING_COVERS; never an all-clear) instead of fuel and arrival (a flood has no ignition), the frame button frames
// the flood, and the loading veil follows the flood's own terrain.
// Brief 6 (web-forensic-flood-3d): with a flood open the exaggeration select is the flood's height boost, always on
// screen as "Height ×10 · auto" (scene/flood/heightBoost.ts: the flood's automatic height from its relief, the user's
// own choice kept per flood in forensicFloodState.boost; choices up to ×20 for the flattest places), kept on phones too.
// Brief 7 (PLAN-7 §5.1, §5.5): "Frame the fire / flood" names the open event's hazard (hazards/openEvent.ts), and the fire
// probe readout ends with the odds dots: "9 of 31 runs by …", one dot per model run, exact counts only (ui/odds/).
import { Aperture, Crosshair, Maximize2, Minimize2, RotateCcw, RotateCw, X } from 'lucide-react'
import { useEffect, useRef, useState, type RefObject } from 'react'
import { DEFAULT_HAZARD } from '../../hazards/table'
import { useOpenEvent } from '../../hazards/openEvent'
import { headingLabel, isRotated } from '../../lib/compass'
import { fmtNumber } from '../../lib/format'
import { fuelInfo } from '../../lib/fuels'
import { fmtAt, fmtTPlus } from '../../lib/time'
import { ROTATE_STEP_DEG } from '../../state/rotation'
import { useFlood } from '../../state/flood'
import { useStore, type Quality } from '../../state/store'
import { useTimeFormat } from '../../state/timeZone'
import { useForensicFlood } from '../../ui/forensic-flood/forensicFloodState'
import { useNow } from '../../ui/hooks'
import { NARROW_QUERY, useMediaQuery } from '../../ui/shell/hooks'
import { OddsDots } from '../../ui/odds/OddsDots'
import { useCompassDrag } from '../../ui/useCompassDrag'
import { useAssetsError, useAssetsLoading } from '../assets'
import { fillCopy } from '../../ui/shell/floodCopy'
import { FLOOD_3D } from '../flood/flood3dCopy'
import { depthOnScreen, useProductsOnScreen, useSatelliteOnScreen } from '../flood/flood3dHooks'
import { floodAssetStore, useFloodAssetsError, useFloodAssetsLoading } from '../flood/floodAssets'
import { floodProbeRows } from '../flood/floodProbe'
import { boostOptions, fmtFactor } from '../flood/heightBoost'
import { camState } from '../camera/cameraState'
import { headingOfAzimuth } from '../camera/heading'
import { useSceneStore } from '../sceneStore'
import './overlays.css'

const HOUR = 3_600_000
const EXAGGERATIONS = [1, 1.5, 2, 3, 5]
const QUALITIES: { v: Quality; label: string }[] = [
  { v: 'high', label: 'High' },
  { v: 'medium', label: 'Med' },
  { v: 'low', label: 'Low' },
]

/** Measures the --safe-* box relative to the scene root into sceneStore.viewInsets. */
function SafeAreaProbe({ rootRef }: { rootRef: RefObject<HTMLDivElement | null> }) {
  const ref = useRef<HTMLDivElement>(null)
  const collapsed = useStore((s) => s.panelsCollapsed)
  useEffect(() => {
    const el = ref.current
    const root = rootRef.current
    if (!el || !root) return
    const measure = () => {
      const r = root.getBoundingClientRect()
      const s = el.getBoundingClientRect()
      if (r.width < 2 || r.height < 2) return
      useSceneStore.getState().setViewInsets({
        top: Math.max(0, Math.round(s.top - r.top)),
        right: Math.max(0, Math.round(r.right - s.right)),
        bottom: Math.max(0, Math.round(r.bottom - s.bottom)),
        left: Math.max(0, Math.round(s.left - r.left)),
      })
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    ro.observe(root)
    window.addEventListener('resize', measure)
    const t = window.setTimeout(measure, 250) // after panel transitions
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', measure)
      window.clearTimeout(t)
    }
  }, [rootRef, collapsed])
  return <div ref={ref} className="sc-safe-probe" aria-hidden />
}

/** ⟲ / ⟳: turn the view 15° left / right (as Q / E). */
function TurnButton({ dir }: { dir: -1 | 1 }) {
  const label = dir < 0 ? `Turn left ${ROTATE_STEP_DEG}° (Q)` : `Turn right ${ROTATE_STEP_DEG}° (E)`
  return (
    <button type="button" className="sc-icon-btn sc-turn-btn" aria-label={label} data-tip={label} onClick={() => useSceneStore.getState().issueCameraCommand('rotate', dir * ROTATE_STEP_DEG)}>
      {dir < 0 ? <RotateCcw aria-hidden="true" /> : <RotateCw aria-hidden="true" />}
    </button>
  )
}

/** The compass: the needle points north on screen; drag it around to turn the view, click for north up. */
function Compass() {
  const bearing = useSceneStore((s) => s.camera?.bearingDeg ?? 0)
  const polar = useSceneStore((s) => s.camera?.polarDeg ?? 0)
  const { props, dragging } = useCompassDrag({
    bearing: () => headingOfAzimuth(camState.azimuth),
    setBearing: (deg) => useSceneStore.getState().issueCameraCommand('set-heading', deg),
    northUp: () => useSceneStore.getState().issueCameraCommand('reset-north'),
    rotateBy: (deg) => useSceneStore.getState().issueCameraCommand('rotate', deg),
  })
  const rotated = isRotated(bearing)
  const heading = headingLabel(bearing)
  const tilt = Math.round(90 - polar)
  const label = rotated
    ? `Compass, heading ${heading}, tilt ${tilt}°: click for north up, drag or press ← → to turn the view`
    : `Compass, north is up, tilt ${tilt}°: drag or press ← → to turn the view`
  const tip = rotated ? `Heading ${heading}. Click for north up; drag to turn (Q / E, N)` : 'North is up. Drag to turn the view (Q / E, N for north up)'
  return (
    <div className="sc-compass-wrap">
      <div className="sc-compass-row">
        <button type="button" className={`sc-glass sc-compass${dragging ? ' is-dragging' : ''}`} aria-label={label} data-tip={dragging ? undefined : tip} {...props}>
          <svg width="18" height="26" viewBox="0 0 14 20" style={{ transform: `rotate(${-bearing}deg)` }} aria-hidden="true">
            <path d="M7 1 L11 10 L3 10 Z" className="sc-needle-n" />
            <path d="M7 19 L11 10 L3 10 Z" className="sc-needle-s" />
          </svg>
        </button>
        <div className="sc-glass sc-turn" role="group" aria-label="Turn the view">
          <TurnButton dir={-1} />
          <TurnButton dir={1} />
        </div>
      </div>
      <div className="sc-compass-tilt" aria-hidden>
        {heading} · {tilt}°
      </div>
    </div>
  )
}

const NICE = [1, 2, 2.5, 5]
function niceLength(maxM: number): number {
  const p = Math.pow(10, Math.floor(Math.log10(Math.max(1e-6, maxM))))
  let best = p
  for (const k of NICE) if (k * p <= maxM) best = k * p
  return best
}
function fmtLen(m: number): string {
  if (m >= 1000) return `${fmtNumber(m / 1000, m % 1000 === 0 ? 0 : 1)} km`
  return `${fmtNumber(m)} m`
}

function ScaleBar() {
  const mpp = useSceneStore((s) => s.camera?.metersPerPixel ?? 0)
  if (!mpp || !Number.isFinite(mpp)) return null
  const len = niceLength(mpp * 150) // nice step ratios <= 2, so the bar is 75..150 px
  const px = Math.max(30, Math.round(len / mpp))
  const half = len / 2
  return (
    <div className="sc-glass sc-scale" title="Scale at the view centre">
      <div className="sc-scale-labels" style={{ width: px }}>
        <span style={{ left: 0 }}>0</span>
        {px >= 112 && <span style={{ left: px / 2 }}>{len >= 1000 ? fmtNumber(half / 1000, half % 1000 === 0 ? 0 : 1) : fmtNumber(half)}</span>}
        <span style={{ left: px }}>{fmtLen(len)}</span>
      </div>
      <div className="sc-scale-bar" style={{ width: px }} />
    </div>
  )
}

function useFullscreen(): [boolean, () => void] {
  const [fs, setFs] = useState(() => typeof document !== 'undefined' && Boolean(document.fullscreenElement))
  useEffect(() => {
    const on = () => setFs(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', on)
    return () => document.removeEventListener('fullscreenchange', on)
  }, [])
  const toggle = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
    else void document.documentElement.requestFullscreen?.().catch(() => undefined)
  }
  return [fs, toggle]
}

function ViewDock() {
  const viewMode = useStore((s) => s.viewMode)
  const setViewMode = useStore((s) => s.setViewMode)
  const exaggeration = useStore((s) => s.exaggeration)
  const setExaggeration = useStore((s) => s.setExaggeration)
  const quality = useStore((s) => s.quality)
  const setQuality = useStore((s) => s.setQuality)
  const dof = useStore((s) => s.dof)
  const setDof = useStore((s) => s.setDof)
  const issue = useSceneStore((s) => s.issueCameraCommand)
  const floodId = useFlood((s) => s.floodId)
  // brief 7 (PLAN-7 §5.1): the open event's hazard names what "Frame" frames (hazards/openEvent.ts)
  const what = useOpenEvent()?.hazard ?? DEFAULT_HAZARD
  // a flood's height boost (brief 6): its automatic value, once its 3D assets are loaded
  const autoBoost = floodAssetStore((s) => (floodId != null && s.assets?.manifest.id === floodId ? s.assets.flood.boost.factor : null))
  const [fs, toggleFs] = useFullscreen()
  const exOptions = autoBoost != null ? boostOptions(autoBoost, exaggeration) : EXAGGERATIONS.includes(exaggeration) ? EXAGGERATIONS : [...EXAGGERATIONS, exaggeration].sort((a, b) => a - b)
  // phones (brief 6): a flood's dock keeps "Height ×3" (without "· auto"), the 2D / 3D switch, the scale and "Frame";
  // depth of field and full screen give way so the row fits
  const narrow = useMediaQuery(NARROW_QUERY)
  const compactFlood = autoBoost != null && narrow
  const exLabel = (v: number) => (autoBoost == null ? `${v}×` : fillCopy(v === autoBoost && !compactFlood ? FLOOD_3D.heightAuto : FLOOD_3D.height, { n: fmtFactor(v) }))
  const exTitle = autoBoost != null ? fillCopy(FLOOD_3D.heightTip, { n: fmtFactor(exaggeration) }) : 'Vertical exaggeration'
  const setEx = (v: number) => {
    if (autoBoost != null && floodId != null) useForensicFlood.getState().setBoost(floodId, v === autoBoost ? null : v)
    else setExaggeration(v)
  }
  const dofAvailable = viewMode === '3d' && quality !== 'low'
  return (
    <div className="sc-dock">
      <ScaleBar />
      <div className="sc-glass sc-group" role="group" aria-label="View">
        {(['2d', '3d'] as const).map((m) => (
          <button key={m} type="button" className="sc-seg" aria-pressed={viewMode === m} onClick={() => setViewMode(m)} title={m === '2d' ? 'Top-down map view' : 'Oblique 3D view'}>
            {m.toUpperCase()}
          </button>
        ))}
      </div>
      <div className="sc-glass sc-group" role="group" aria-label="Rendering">
        <label className={autoBoost != null ? 'sc-select sc-height' : 'sc-select'} title={exTitle}>
          <span className="sr-only">{autoBoost != null ? FLOOD_3D.heightSelect : 'Vertical exaggeration'}</span>
          <select value={exaggeration} onChange={(e) => setEx(Number(e.target.value))}>
            {exOptions.map((v) => (
              <option key={v} value={v}>
                {exLabel(v)}
              </option>
            ))}
          </select>
        </label>
        <span className={autoBoost != null ? 'sc-sep sc-height-sep' : 'sc-sep'} />
        <label className="sc-select" title="Rendering quality">
          <span className="sr-only">Quality</span>
          <select value={quality} onChange={(e) => setQuality(e.target.value as Quality)}>
            {QUALITIES.map((q) => (
              <option key={q.v} value={q.v}>
                {q.label}
              </option>
            ))}
          </select>
        </label>
        <span className="sc-sep" />
        {!compactFlood && (
          <button
            type="button"
            className="sc-icon-btn"
            aria-pressed={dof && dofAvailable}
            disabled={!dofAvailable}
            style={dofAvailable ? undefined : { opacity: 0.35 }}
            onClick={() => setDof(!dof)}
            title={dofAvailable ? `Depth of field ${dof ? 'on' : 'off'}` : 'Depth of field (3D view, medium/high quality)'}
            aria-label="Toggle depth of field"
          >
            <Aperture />
          </button>
        )}
        <button type="button" className="sc-icon-btn" onClick={() => issue('frame-fire')} title={`Frame the ${what}`} aria-label={`Frame the ${what}`}>
          <Crosshair />
        </button>
        {!compactFlood && (
          <button type="button" className="sc-icon-btn" aria-pressed={fs} onClick={toggleFs} title={fs ? 'Exit fullscreen' : 'Fullscreen'} aria-label="Toggle fullscreen">
            {fs ? <Minimize2 /> : <Maximize2 />}
          </button>
        )}
      </div>
    </div>
  )
}

/** CSS size of an element, kept current with a ResizeObserver. */
function useElementSize(ref: RefObject<HTMLElement | null>): { w: number; h: number } {
  const [size, setSize] = useState({ w: 0, h: 0 })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const update = () => setSize((s) => (s.w === el.clientWidth && s.h === el.clientHeight ? s : { w: el.clientWidth, h: el.clientHeight }))
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref])
  return size
}

function ProbeReadout({ area }: { area: { w: number; h: number } }) {
  const tf = useTimeFormat()
  const probe = useSceneStore((s) => s.probe)
  const interacting = useSceneStore((s) => s.interacting)
  const style = useStore((s) => s.visualStyle)
  const manifest = useStore((s) => s.manifest)
  const timeMs = useStore((s) => s.timeMs)
  const ref = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState({ w: 240, h: 130 })
  // re-measure the readout when its layout can change (row set / fuel name)
  const fuelCode = probe?.fuel
  const hasArrival = probe?.arrivalH != null
  const hasP = probe?.pBurn != null
  const odds = probe?.burnedRuns != null && probe.runs != null && probe.runEndMs != null ? { k: probe.burnedRuns, n: probe.runs, endMs: probe.runEndMs } : null
  // the zero line adds a second line (review R6)
  const oddsShape = odds ? `${odds.n}|${odds.k === 0 ? 0 : 1}` : ''
  useEffect(() => {
    const el = ref.current
    if (el) setBox((b) => (b.w === el.offsetWidth && b.h === el.offsetHeight ? b : { w: el.offsetWidth, h: el.offsetHeight }))
  }, [fuelCode, hasArrival, hasP, oddsShape])
  if (!probe || interacting || style === 'realistic' || !manifest || probe.screenX == null || probe.screenY == null) return null
  const origin = manifest.time_origin_ms
  const ignH = manifest.ignition ? (manifest.ignition.t_ms - origin) / HOUR : null
  const tH = (timeMs - origin) / HOUR
  const fuel = fuelInfo(probe.fuel)
  const slopeDeg = (Math.atan(probe.slope) * 180) / Math.PI
  const burnedNow = probe.arrivalH != null && probe.arrivalH <= tH
  const pw = area.w || 4000
  const ph = area.h || 4000
  let x = probe.screenX + 18
  let y = probe.screenY + 18
  if (x + box.w > pw - 8) x = probe.screenX - box.w - 18
  if (y + box.h > ph - 8) y = probe.screenY - box.h - 18
  return (
    <div ref={ref} className="sc-glass sc-probe" style={{ transform: `translate(${Math.round(x)}px, ${Math.round(y)}px)` }}>
      <div className="sc-probe-coord">
        {Math.abs(probe.lat).toFixed(5)}°{probe.lat >= 0 ? 'N' : 'S'} {Math.abs(probe.lon).toFixed(5)}°{probe.lon >= 0 ? 'E' : 'W'}
      </div>
      <div className="sc-probe-row">
        <span>ELEV</span>
        <span>
          {fmtNumber(probe.elev)} m <span className="sc-dim">·</span> {fmtNumber(slopeDeg)}° slope
        </span>
      </div>
      <div className="sc-probe-row">
        <span>FUEL</span>
        <span>
          {fuel.label}
          {probe.canopyPct != null && probe.canopyPct > 0 ? (
            <>
              {' '}
              <span className="sc-dim">·</span> {fmtNumber(probe.canopyPct)}% canopy
            </>
          ) : null}
        </span>
      </div>
      <div className="sc-probe-fuel">{fuel.name}</div>
      <div className="sc-probe-row">
        <span>ARRIVAL</span>
        {probe.arrivalH == null ? (
          <span className="sc-dim">unburned</span>
        ) : (
          <span className={burnedNow ? 'sc-hot' : undefined}>
            {fmtAt(origin + probe.arrivalH * HOUR, tf)}
            {ignH != null ? ` ${fmtTPlus(probe.arrivalH - ignH)}` : ''}
          </span>
        )}
      </div>
      {probe.pBurn != null && (
        <div className="sc-probe-row">
          <span>P(BURN)</span>
          <span>
            {fmtNumber(probe.pBurn * 100)}% <span className="sc-dim">by horizon</span>
            {probe.pBurnNow != null ? (
              <>
                {' '}
                <span className="sc-dim">·</span> {fmtNumber(probe.pBurnNow * 100)}% now
              </>
            ) : null}
          </span>
        </div>
      )}
      {/* brief 7 (D12, PLAN-7 §5.5): the runs that reached the pixel by the end of the run, one dot each (exact only) */}
      {odds && <OddsDots k={odds.k} n={odds.n} by={fmtAt(odds.endMs, tf, { zone: true })} size="sm" caption="hover" className="sc-probe-odds" />}
    </div>
  )
}

/** The flood layers under the cursor (hybrid / parametric styles, as the fire probe): coordinates, elevation and slope,
 *  then what each flood layer says at the spot (scene/flood/floodProbe.ts, review WFF-R1): the NWS products drawn at the
 *  handle, the satellite pass's own sentence, the NWS forecast area, FEMA / the category map / the model only while on
 *  (and the model only where it maps water), and NOTHING_COVERS when no layer covers the spot. Values wrap, never cut. */
function FloodProbeReadout({ area }: { area: { w: number; h: number } }) {
  const probe = useSceneStore((s) => s.probe)
  const interacting = useSceneStore((s) => s.interacting)
  const style = useStore((s) => s.visualStyle)
  const assets = floodAssetStore((s) => s.assets)
  const L = useForensicFlood((s) => s.layers)
  const cursorMs = useFlood((s) => s.cursorMs)
  const tf = useTimeFormat()
  const nowMs = useNow(60_000)
  const ref = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState({ w: 300, h: 140 })
  const key = probe ? `${Math.round(probe.x / 50)}|${Math.round(probe.z / 50)}` : ''
  useEffect(() => {
    const el = ref.current
    if (el) setBox((b) => (b.w === el.offsetWidth && b.h === el.offsetHeight ? b : { w: el.offsetWidth, h: el.offsetHeight }))
  }, [key])
  const fl = assets?.flood
  // brief 6 (playback): the satellite pass on screen at the chart's handle
  const satOnScreen = useSatelliteOnScreen(fl ?? null)
  const products = useProductsOnScreen(fl ?? null)
  // the depth raster on screen, subscribed so a still hover follows a new pass during Play (review WFF3D-R9)
  const depth = depthOnScreen((s) => s.data)
  if (!probe || interacting || style === 'realistic' || !assets || !fl || probe.screenX == null || probe.screenY == null) return null
  const slopeDeg = (Math.atan(probe.slope) * 180) / Math.PI
  const { rows, note } = floodProbeRows({ flood: fl, layers: L, extent: assets.extent, point: { x: probe.x, z: probe.z, lon: probe.lon, lat: probe.lat }, cursorMs, nowMs, tf, depth, satOnScreen, products })
  const pw = area.w || 4000
  const ph = area.h || 4000
  let x = probe.screenX + 18
  let y = probe.screenY + 18
  if (x + box.w > pw - 8) x = probe.screenX - box.w - 18
  if (y + box.h > ph - 8) y = probe.screenY - box.h - 18
  return (
    <div ref={ref} className="sc-glass sc-probe fxf-probe" style={{ transform: `translate(${Math.round(x)}px, ${Math.round(y)}px)` }}>
      <div className="sc-probe-coord">
        {Math.abs(probe.lat).toFixed(5)}°{probe.lat >= 0 ? 'N' : 'S'} {Math.abs(probe.lon).toFixed(5)}°{probe.lon >= 0 ? 'E' : 'W'}
      </div>
      <div className="sc-probe-row">
        <span>ELEV</span>
        <span>
          {fmtNumber(probe.elev)} m <span className="sc-dim">·</span> {fmtNumber(slopeDeg)}° slope
        </span>
      </div>
      {rows.map((r) => (
        <div key={r.key} className={`fxf-probe-row${r.tone ? ` is-${r.tone}` : ''}`}>
          <span>{r.label}</span>
          <span>{r.text}</span>
        </div>
      ))}
      {note && <p className="fxf-probe-note">{note}</p>}
    </div>
  )
}

function QualityToast() {
  const suggestion = useSceneStore((s) => s.qualitySuggestion)
  const fps = useSceneStore((s) => s.fps)
  const setSuggestion = useSceneStore((s) => s.setQualitySuggestion)
  const setQuality = useStore((s) => s.setQuality)
  if (!suggestion) return null
  return (
    <div className="sc-glass sc-toast" role="status">
      <span>
        Low frame rate (<b className="mono">{Math.round(fps)} fps</b>). Switch to <b>{suggestion === 'medium' ? 'Medium' : 'Low'}</b> quality?
      </span>
      <button type="button" className="sc-toast-btn" onClick={() => setQuality(suggestion)}>
        Switch
      </button>
      <button type="button" className="sc-toast-x" aria-label="Dismiss" onClick={() => setSuggestion(null)}>
        <X size={14} />
      </button>
    </div>
  )
}

function LoadingVeil() {
  const flood = useFlood((s) => s.floodId != null)
  const fireLoading = useAssetsLoading()
  const fireError = useAssetsError()
  const floodLoading = useFloodAssetsLoading()
  const floodError = useFloodAssetsError()
  const loading = flood ? floodLoading : fireLoading
  const error = flood ? floodError : fireError
  const ready = useSceneStore((s) => s.terrainReady)
  const fireManifest = useStore((s) => s.manifest?.status === 'ready')
  const floodManifest = useFlood((s) => s.manifest?.status === 'ready')
  const hasManifest = flood ? floodManifest : fireManifest
  if (error && !ready) {
    return (
      <div className="sc-loading">
        <div className="sc-loading-err">Could not load the terrain: {error}</div>
      </div>
    )
  }
  if (!hasManifest || ready || !loading) return null
  return (
    <div className="sc-loading" role="status">
      <span>Loading terrain</span>
      <div className="sc-loading-bar" />
    </div>
  )
}

export function SceneOverlays({ rootRef }: { rootRef: RefObject<HTMLDivElement | null> }) {
  const ready = useSceneStore((s) => s.terrainReady)
  const flood = useFlood((s) => s.floodId != null)
  const area = useElementSize(rootRef)
  return (
    <div className="sc-ui">
      <SafeAreaProbe rootRef={rootRef} />
      {ready && <Compass />}
      {ready && <ViewDock />}
      {flood ? <FloodProbeReadout area={area} /> : <ProbeReadout area={area} />}
      <QualityToast />
      <LoadingVeil />
    </div>
  )
}
