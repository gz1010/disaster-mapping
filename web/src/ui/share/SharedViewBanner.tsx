// The "Shared view" banner (brief 7, PLAN-7 §5.3 and §5.4 slot): shown when the app opened from a copied link
// (?shared=). where="map": first child of App.tsx's top-centre stack; where="forensic": ForensicWorkspace.tsx, at the top
// of the workspace. Stub by web-foundations (renders nothing); web-odds-links fills it.
export function SharedViewBanner({ where }: { where: 'map' | 'forensic' }) {
  void where
  return null
}
