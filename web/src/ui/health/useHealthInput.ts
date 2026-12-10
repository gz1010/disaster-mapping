// What the data-health panel reads (brief 7, PLAN-7 §6.6, §7.8): the answers the web already has, gathered for
// healthModel.ts. No new route. While the panel is open it asks GET /api/live/status and GET /api/floods/status
// itself (once on opening, then every minute), so its loop rows are fresh; the open fire's rows come from the same store
// and official answers as the Updates panel's "Data status" (ui/shell/UpdatesPanel.tsx), the open flood's from its
// manifest, and the optional layers' from the answers ExtrasSync published (map views only: Forensic does not fetch
// them).
import { useEffect, useMemo, useRef, useState } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { getLiveStatus } from '../../api/client'
import { getFloodStatus } from '../../api/floods'
import type { FloodLiveStatus, LiveStatus } from '../../api/types'
import { useExtrasRuntime } from '../../extras/runtime'
import { forIncident } from '../../official/guard'
import { useOfficialNow } from '../../official/hooks'
import { useFlood } from '../../state/flood'
import { useStore } from '../../state/store'
import { useTimeFormat } from '../../state/timeZone'
import { useWorkspace } from '../../state/workspace'
import { useGlossaryView } from '../glossary/glossaryView'
import { useNow } from '../hooks'
import type { ExtrasHealthKey, ExtrasLayerAnswer, HealthInput, StatusAnswer } from './healthModel'

/** The panel asks the two status routes again this often while it is open. */
export const STATUS_REFRESH_MS = 60_000

interface Fetched<T> extends StatusAnswer<T> {
  loading: boolean
}

/** One status route while `enabled`: asked at once, then every STATUS_REFRESH_MS; a failed request keeps the last answer
 *  and says it failed. */
function useStatusRoute<T>(fetcher: (opts: { timeoutMs: number; signal: AbortSignal }) => Promise<T>, enabled: boolean, initial: T | null): Fetched<T> {
  const [st, setSt] = useState<Fetched<T>>({ data: initial, error: false, loading: enabled })
  const fetchRef = useRef(fetcher)
  useEffect(() => {
    fetchRef.current = fetcher
  })
  useEffect(() => {
    if (!enabled) return
    const ctrl = new AbortController()
    const run = async () => {
      setSt((s) => (s.loading ? s : { ...s, loading: true }))
      try {
        const data = await fetchRef.current({ timeoutMs: 10_000, signal: ctrl.signal })
        if (!ctrl.signal.aborted) setSt({ data, error: false, loading: false })
      } catch {
        if (!ctrl.signal.aborted) setSt((s) => ({ data: s.data, error: true, loading: false }))
      }
    }
    void run()
    const t = window.setInterval(() => void run(), STATUS_REFRESH_MS)
    return () => {
      ctrl.abort()
      window.clearInterval(t)
    }
  }, [enabled])
  return st
}

export interface HealthData {
  input: HealthInput
  /** One of the panel's own requests is out (the static word "Checking…", never a spinner). */
  checking: boolean
}

/** The panel's input, while `open`. */
export function useHealthInput(open: boolean): HealthData {
  const view = useGlossaryView()
  const workspace = useWorkspace((s) => s.workspace)
  const nowMs = useNow(30_000)
  const tf = useTimeFormat()
  const stored = useStore((s) => s.liveStatus)
  const live = useStatusRoute<LiveStatus>((o) => getLiveStatus(o), open, stored)
  const flood = useStatusRoute<FloodLiveStatus>((o) => getFloodStatus(o), open, null)

  // the open fire: the Updates panel's data-status inputs and the official answers (store reads only)
  const fire = useStore(
    useShallow((s) => ({
      incidentId: s.incidentId,
      summary: s.summary && s.summary.id === s.incidentId ? s.summary : null,
      manifest: s.manifest?.status === 'ready' && s.manifest.id === s.incidentId ? s.manifest : null,
      perimeters: s.perimeters,
      detections: s.detections,
      forecast: s.forecast,
      weather: s.weather,
    })),
  )
  const official = useOfficialNow()

  // the open flood
  const floodManifest = useFlood((s) => (s.floodId != null && s.manifest?.status === 'ready' && s.manifest.id === s.floodId ? s.manifest : null))

  // the optional layers that are on (map views, an open fire)
  const on = useWorkspace(useShallow((s) => ({ cameras: s.mapLayers.cameras, recentImagery: s.mapLayers.recentImagery })))
  const q = useExtrasRuntime(useShallow((s) => ({ cams: s.cams, imgs: s.imgs })))

  const input = useMemo<HealthInput>(() => {
    const fireOpen = fire.incidentId != null && fire.manifest != null
    let extras: Partial<Record<ExtrasHealthKey, ExtrasLayerAnswer>> | null = null
    if (fireOpen && workspace !== 'forensic') {
      extras = {}
      if (on.cameras) extras.cameras = { data: forIncident(q.cams.data, fire.incidentId), error: q.cams.error }
      if (on.recentImagery) extras.recentImagery = { data: forIncident(q.imgs.data, fire.incidentId), error: q.imgs.error }
    }
    return {
      view,
      live: { data: live.data, error: live.error },
      flood: { data: flood.data, error: flood.error },
      fire: fireOpen
        ? { summary: fire.summary, manifest: fire.manifest, perimeters: fire.perimeters, detections: fire.detections, forecast: fire.forecast, weather: fire.weather, official, officialIdle: workspace === 'forensic', tf }
        : null,
      floodEvent: floodManifest ? { manifest: floodManifest } : null,
      extras,
      nowMs,
      tf,
    }
  }, [view, workspace, live.data, live.error, flood.data, flood.error, fire, official, floodManifest, on, q, nowMs, tf])
  return { input, checking: live.loading || flood.loading }
}
