// Which card a legend or layer row opens (brief 7, PLAN-7 §6.5 "Layer cards", §5.5; CONTRACT §18.4). A LayerInfoKey is
// a key of the plan's card table: the map's layer keys (state/workspace.ts MapLayerKey), Forensic's (state/store.ts
// LayerKey), the flood views' (state/flood.ts FloodLayerKey, ui/forensic-flood/forensicFloodState.ts
// FloodForensicLayer), the NWS fire weather legend row and the picked point. The maps below give each existing layer
// key its card, so a new layer key without a card fails the type check; the panels pass their own keys straight to
// <LayerInfoButton layer>.
// Tabs: layerInfoTabs(layer) lists the card's tabs. Only "How to read" now; web-data-health adds "Source" (PLAN-7 §7.8:
// SourceTab.tsx, layerSources.ts and the tab hook in LayerInfoCard.tsx).
import type { ExtrasLayerKey } from '../../extras/legend'
import type { FloodLayerKey } from '../../state/flood'
import type { LayerKey } from '../../state/store'
import type { MapLayerKey } from '../../state/workspace'
import type { FloodForensicLayer } from '../forensic-flood/forensicFloodState'
import { HOW_TO_READ_TAB } from './howToRead'

export const LAYER_INFO_KEYS = [
  'observed',
  'observedFire',
  'perimeters',
  'detections',
  'forecast',
  'events',
  'evacuation',
  'cameras',
  'recentImagery',
  'nws-fire-weather',
  'terrain',
  'imagery',
  'naip',
  'trees',
  'fuels',
  'burnScar',
  'isochrones',
  'ignition',
  'smoke',
  'wind',
  'aircraft',
  'lattice',
  'contours',
  'telemetry',
  'profilePath',
  'gauges',
  'warnings',
  'forecastArea',
  'satellite',
  'channel',
  'floodplain',
  'model',
  'modelHighFlow',
  'catfim',
  'depth',
  'hand',
  'selection',
] as const

export type LayerInfoKey = (typeof LAYER_INFO_KEYS)[number]

export function isLayerInfoKey(k: string): k is LayerInfoKey {
  return (LAYER_INFO_KEYS as readonly string[]).includes(k)
}

/** Map layers (Public / Command): each its own card. */
export const MAP_LAYER_INFO: Readonly<Record<MapLayerKey, LayerInfoKey>> = {
  observed: 'observed',
  detections: 'detections',
  perimeters: 'perimeters',
  forecast: 'forecast',
  selection: 'selection',
  events: 'events',
  evacuation: 'evacuation',
  cameras: 'cameras',
  recentImagery: 'recentImagery',
}

/** Forensic's fire layers. */
export const FORENSIC_LAYER_INFO: Readonly<Record<LayerKey, LayerInfoKey>> = {
  terrain: 'terrain',
  imagery: 'imagery',
  trees: 'trees',
  fuels: 'fuels',
  burnScar: 'burnScar',
  observedFire: 'observedFire',
  isochrones: 'isochrones',
  forecast: 'forecast',
  detections: 'detections',
  perimeters: 'perimeters',
  smoke: 'smoke',
  ignition: 'ignition',
  lattice: 'lattice',
  contours: 'contours',
  telemetry: 'telemetry',
  wind: 'wind',
  aircraft: 'aircraft',
  profilePath: 'profilePath',
}

/** The flood map views' layers (Public / Command). `events` are the listed floods' markers, whose card is the updates
 *  feed's places. */
export const FLOOD_LAYER_INFO: Readonly<Record<FloodLayerKey, LayerInfoKey>> = {
  events: 'events',
  gauges: 'gauges',
  warnings: 'warnings',
  forecastArea: 'forecastArea',
  satellite: 'satellite',
  channel: 'channel',
  floodplain: 'floodplain',
  model: 'model',
  catfim: 'catfim',
  modelHighFlow: 'modelHighFlow',
}

/** Forensic's flood layers. */
export const FLOOD_FORENSIC_LAYER_INFO: Readonly<Record<FloodForensicLayer, LayerInfoKey>> = {
  terrain: 'terrain',
  naip: 'naip',
  floodplain: 'floodplain',
  satellite: 'satellite',
  forecastArea: 'forecastArea',
  warnings: 'warnings',
  gauges: 'gauges',
  catfim: 'catfim',
  model: 'model',
  contours: 'contours',
  telemetry: 'telemetry',
  depth: 'depth',
  hand: 'hand',
}

/** The optional sources' legend rows (extras/legend.ts ExtrasLayerKey). */
export const EXTRAS_LAYER_INFO: Readonly<Record<ExtrasLayerKey, LayerInfoKey>> = {
  evacuation: 'evacuation',
  cameras: 'cameras',
  recentImagery: 'recentImagery',
  fireWeather: 'nws-fire-weather',
}

export type LayerInfoTabId = 'how' | 'source'

export interface LayerInfoTab {
  id: LayerInfoTabId
  label: string
}

const HOW_TAB: LayerInfoTab = { id: 'how', label: HOW_TO_READ_TAB }

/** The tabs of a layer's card, in order. Only "How to read" now (web-data-health adds "Source" here). */
export function layerInfoTabs(layer: LayerInfoKey): readonly LayerInfoTab[] {
  void layer
  return [HOW_TAB]
}
