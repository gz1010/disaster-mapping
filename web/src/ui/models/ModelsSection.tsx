// The weather-model block of the Command Analysis drawer and the Forensic Analysis tab (web-model-compare): filled at M2
// and M3 (the comparison, the official block and the outlook).
export function ModelsSection({ where }: { where: 'command' | 'forensic' }) {
  return <div hidden data-models-section={where} />
}
