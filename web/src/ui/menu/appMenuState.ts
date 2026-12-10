// The "More" menu's panel state (brief 7, PLAN-7 §5.3): which panel the menu opened, if any. The data-health panel
// (ui/health/DataHealthPanel.tsx, web-data-health) is a panel, not a page (D10); the glossary and the scorecard are
// pages (state/page.ts openPage).
import { create } from 'zustand'

export type AppMenuPanel = 'data-health'

export interface AppMenuState {
  panel: AppMenuPanel | null
  openPanel: (panel: AppMenuPanel) => void
  closePanel: () => void
}

export const useAppMenu = create<AppMenuState>()((set) => ({
  panel: null,
  openPanel: (panel) => set({ panel }),
  closePanel: () => set({ panel: null }),
}))
