// The data-health panel (brief 7, PLAN-7 §5.3; D10: a panel, not a page): one row per source with its last check and
// the age of its newest data. Opened from the "More" menu (useAppMenu panel 'data-health'). Mounted once in App.tsx.
// Stub by web-foundations (renders nothing); web-data-health fills it.
import { useAppMenu } from '../menu/appMenuState'

export function DataHealthPanel() {
  const open = useAppMenu((s) => s.panel === 'data-health')
  if (!open) return null
  return null
}
