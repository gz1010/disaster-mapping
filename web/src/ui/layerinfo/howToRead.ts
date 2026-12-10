// The layer cards' lines (brief 7, PLAN-7 §6.5 "Layer cards"; CONTRACT §18.4): three fixed lines per layer, Is / Is not /
// How old, word for word from the plan's table and reviewed before release. Every "How old" line ends with the layer's
// own time when the app has it ("Shown: {time}", howOldLine). Pure data: ui/layerinfo/LayerInfoCard.tsx shows them, and
// the wording guard (layerInfo.test.ts) checks them (plain words, never "safe" or "low risk", no all-clear, neutral
// about AI).
// One row of the plan's table can serve several keys (`observed` on the map and `observedFire` in Forensic read the
// same); `selection` is this role's addition (the plan's table has no row for the picked point; report: beyond the
// table).
import type { LayerInfoKey } from './layerInfoKeys'

export interface HowToRead {
  /** What the layer is. */
  is: string
  /** What it is not (the limit a reader must not miss). */
  isNot: string
  /** How old its data are (then "Shown: {time}" when the app knows the layer's own time). */
  howOld: string
}

export const LINE_LABELS = { is: 'Is', isNot: 'Is not', howOld: 'How old' } as const

/** The "How to read" tab's label (ui/layerinfo/layerInfoKeys.ts layerInfoTabs). */
export const HOW_TO_READ_TAB = 'How to read'

/** The "i" button's accessible name and tip: "How to read: {layer}". */
export const howToReadLabel = (label: string) => `${HOW_TO_READ_TAB}: ${label}`

/** The close button of a card. */
export const CLOSE_CARD = 'Close'

const OBSERVED: HowToRead = {
  is: 'The area the app estimates had burned by the timeline time, rebuilt from satellite heat detections and mapped perimeters.',
  isNot: "A survey of the burned ground, or the fire's exact edge.",
  howOld: 'As new as the latest detection or perimeter in it; satellites pass a few times a day.',
}
const IMAGERY: HowToRead = {
  is: 'Aerial photos (USGS / USDA NAIP).',
  isNot: 'A live or recent view: they were taken before this event.',
  howOld: 'Usually one to three years old.',
}
const DRAWING_AIDS: HowToRead = {
  is: 'Drawing aids: a dot lattice, elevation lines, readouts and the profile line.',
  isNot: 'Data of their own.',
  howOld: 'Follow the terrain and the timeline.',
}
const MODEL: HowToRead = {
  is: "Experimental model output from NOAA's National Water Model.",
  isNot: 'An official forecast or an observation.',
  howOld: "The model run's time.",
}

export const HOW_TO_READ: Readonly<Record<LayerInfoKey, HowToRead>> = {
  observed: OBSERVED,
  observedFire: OBSERVED,
  perimeters: {
    is: 'Fire outlines that agencies mapped, each with its own time.',
    isNot: 'The fire now: a perimeter shows the fire when it was mapped.',
    howOld: 'Hours to days old; each outline carries its time.',
  },
  detections: {
    is: 'Places where satellites saw unusual heat, each a square of 375 m to 2 km.',
    isNot: 'The exact fire edge, or every fire: clouds, smoke and timing hide some.',
    howOld: 'NASA lists most detections within about 3 hours of the satellite pass.',
  },
  forecast: {
    is: "Experimental model output: where the model's runs put the fire, as the share of runs that reached each spot.",
    isNot: 'An observation, an official forecast, or advice on when to leave. Outside the modeled area nothing is known.',
    howOld: "Made at the run's issue time, from the weather and fire data of that moment.",
  },
  events: {
    is: 'Places named in the updates feed.',
    isNot: 'Every event, or an exact location when it says "approximate".',
    howOld: 'Each update carries its own time.',
  },
  evacuation: {
    is: 'Official evacuation orders and warnings from local officials, word for word, with the issuing authority.',
    isNot: 'Available everywhere: only some states publish them in a form the app can read. No zone shown is not an all-clear.',
    howOld: "As new as the issuer's last update, shown with each zone.",
  },
  cameras: {
    is: 'Public wildfire and traffic cameras near the fire; an image loads when you ask.',
    isNot: 'A live view of the fire everywhere: cameras point where their operators turn them.',
    howOld: 'Each image carries the time it was taken.',
  },
  recentImagery: {
    is: 'Recent satellite images of the area, with their time, cloud and detail.',
    isNot: 'Live imagery.',
    howOld: 'Days old as a rule; each image carries its time.',
  },
  'nws-fire-weather': {
    is: 'Official NWS Red Flag Warnings and Fire Weather Watches in effect, outline only.',
    isNot: "Every fire-weather danger, or the model's view. No outline is not an all-clear.",
    howOld: 'As issued by NWS; each alert carries its own times.',
  },
  terrain: {
    is: 'The shape of the ground from USGS elevation data.',
    isNot: 'Buildings or trees.',
    howOld: 'Elevation data are years old; the ground changes little.',
  },
  imagery: IMAGERY,
  naip: IMAGERY,
  trees: {
    is: "Trees drawn from LANDFIRE's canopy cover and height.",
    isNot: 'Each real tree.',
    howOld: 'LANDFIRE maps are updated every few years.',
  },
  fuels: {
    is: 'The vegetation that can burn, by LANDFIRE fuel type.',
    isNot: "What burned, or today's dryness.",
    howOld: 'LANDFIRE maps are updated every few years.',
  },
  burnScar: {
    is: 'How much the ground changed, from Sentinel-2 images before and after.',
    isNot: 'Damage to buildings, or how hot the fire was.',
    howOld: 'As new as the latest clear Sentinel-2 image.',
  },
  isochrones: {
    is: 'Lines joining places the observed fire reached at the same time.',
    isNot: 'Exact times: they come from the reconstruction.',
    howOld: 'Built from the detections and perimeters in the bundle.',
  },
  ignition: {
    is: 'Where and when the fire started, as the record or the earliest detections show.',
    isNot: 'A confirmed cause or exact spot.',
    howOld: "From the fire's record.",
  },
  smoke: {
    is: "A picture of smoke drifting with the model's wind, for orientation.",
    isNot: 'Measured smoke or air quality.',
    howOld: 'Follows the timeline time.',
  },
  wind: {
    is: 'Wind streaks from the weather model at the timeline time.',
    isNot: "Measured wind, or canyon winds smaller than the model's boxes.",
    howOld: "The weather model's run time; a forecast after the latest hour.",
  },
  aircraft: {
    is: 'Firefighting aircraft from open ADS-B data.',
    isNot: 'Every aircraft, or their mission.',
    howOld: 'Refreshed about every 10 seconds when available.',
  },
  lattice: DRAWING_AIDS,
  contours: DRAWING_AIDS,
  telemetry: DRAWING_AIDS,
  profilePath: DRAWING_AIDS,
  gauges: {
    is: 'River gauges and their latest readings and NWS forecasts.',
    isNot: 'Every river: many streams have no gauge.',
    howOld: 'Each reading carries its time; NWS forecasts their issue time.',
  },
  warnings: {
    is: 'NWS flood warnings, watches and advisories, word for word.',
    isNot: 'A map of where water is. No product is not an all-clear.',
    howOld: 'As issued by NWS, with their own times.',
  },
  forecastArea: {
    is: "NOAA's forecast of the flooded area along forecast rivers.",
    isNot: 'Water seen now.',
    howOld: "The forecast's reference time.",
  },
  satellite: {
    is: "Water mapped from one satellite pass (NASA OPERA), including the river's normal water.",
    isNot: 'All flood water: clouds and trees hide some.',
    howOld: "NASA lists a pass 2 to 4 days after it was taken.",
  },
  channel: {
    is: 'The river channels from the national river map.',
    isNot: 'Where water is today.',
    howOld: 'A reference map, rarely updated.',
  },
  floodplain: {
    is: "FEMA's planning map of land with a 1 % chance of flooding in any year.",
    isNot: "Today's flood.",
    howOld: "The map's effective date.",
  },
  model: MODEL,
  modelHighFlow: MODEL,
  catfim: {
    is: 'NWS maps of what flooding at each flood category would cover.',
    isNot: "Today's flood.",
    howOld: 'Reference maps, updated rarely.',
  },
  depth: {
    is: "An estimate of water depth inside the mapped water, from the ground's height at its edge.",
    isNot: 'Measured depth; often off by a metre or more.',
    howOld: 'From the pass it was built from.',
  },
  hand: {
    is: 'How high the ground is above the nearest channel.',
    isNot: 'A flood map.',
    howOld: 'From the elevation data.',
  },
  selection: {
    is: 'The point you picked: a map click, coordinates, an address, an event, or your shared location.',
    isNot: 'An exact position when a dashed ring marks it as approximate.',
    howOld: 'It stays until you clear it or pick another point.',
  },
}

/** The card's lines for a layer. */
export function howToRead(layer: LayerInfoKey): HowToRead {
  return HOW_TO_READ[layer]
}

/** The "How old" line with the layer's own time when the app has it: "… Shown: {time}." */
export function howOldLine(line: string, shown?: string | null): string {
  const t = shown?.trim()
  return t ? `${line} Shown: ${t}.` : line
}
