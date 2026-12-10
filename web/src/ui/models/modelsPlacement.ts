// Where the weather-model block (ModelsSection.tsx) shows (brief 7, PLAN-7 §5.5): the Command Analysis drawer for a
// live fire (the map workspace's Command preset), the Forensic Analysis tab for any built fire, never in Public.
import { useShallow } from 'zustand/react/shallow'
import { useStore } from '../../state/store'
import { useWorkspace } from '../../state/workspace'

export type ModelsWhere = 'command' | 'forensic'

/** True when the block shows: Command = the map workspace's Command preset with a live fire; Forensic = the Forensic
 *  workspace with any built fire. Never in Public. */
export function showModelsSection(where: ModelsWhere, s: { workspace: string; preset: string; mode: string | null | undefined; ready: boolean }): boolean {
  if (!s.ready) return false
  if (where === 'command') return s.workspace === 'map' && s.preset === 'command' && s.mode === 'live'
  return s.workspace === 'forensic'
}

/** The open fire's id when the block shows at `where`, else null. */
export function useModelsSectionFor(where: ModelsWhere): string | null {
  const { id, mode, ready } = useStore(
    useShallow((s) => ({ id: s.manifest?.id ?? null, mode: s.manifest?.mode, ready: s.manifest?.status === 'ready' })),
  )
  const { workspace, preset } = useWorkspace(useShallow((s) => ({ workspace: s.workspace, preset: s.preset })))
  return id && showModelsSection(where, { workspace, preset, mode, ready }) ? id : null
}
