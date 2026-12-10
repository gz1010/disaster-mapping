// The glossary's words (brief 7, PLAN-7 §6.5 G2; CONTRACT §18.4 and §18.6): fixed text written once and read by a
// person before release (decision 3a: no generated text). Each term has
//   - `id` (the ?page=glossary&term=<id> value), `name` and `definition` (plain words; the 17 rows marked R in PLAN-7
//     §6.5 are the README's "A few words explained" rows, word for word; a test compares them);
//   - `views`: where it is listed. Six model-only terms are ['command', 'forensic'] (D17, critique F4): under
//     preset=public the page, its search, its count, withTerms() and <Term> leave them out;
//   - `match`: the words withTerms() marks with a dotted underline (lower case, the first occurrence only);
//   - `official`: the agency that defines the word, with a link. Two NWS definitions are quoted word for word, copied
//     from NWS's own pages and checked again on 2026-12-10 (critique F17; never written from memory):
//       Red Flag Warning   https://forecast.weather.gov/glossary.php?word=red+flag+warning (the NWS glossary)
//       Fire Weather Watch https://www.weather.gov/safety/wildfire-ww (NWS "Red Flag Warnings & Fire Weather Watches":
//                          the NWS glossary answers "Sorry there are no matches for fire weather watch", so its
//                          words come from this NWS page instead)
//     Oregon's evacuation level names ("Be Ready", "Be Set", "Go Now") were checked the same day in Oregon OEM's news
//     release of May 24, 2024 (the PDF linked below). Every NWS link answered that day, each with its own entry.
//     The NWCG glossary (https://www.nwcg.gov/publications/pms205) answered "503 Service Temporarily Unavailable" for
//     its whole site twice that morning, then 200 with its own page ("NWCG Glossary of Wildland Fire, PMS 205") on the
//     one later check the same day, so the nine terms PLAN-7 marks (NWCG) link to it. NWCG_LINK_CHECKED drops the
//     link again if it stops answering (PLAN-7 §6.5: a link that fails is dropped, not guessed).
// Words never give advice: "Warning" and "Watch" quote the NWS, and nothing here says when to leave.

import { officialLink } from './glossaryCopy'

export type GlossaryView = 'public' | 'command' | 'forensic'

export const ALL_VIEWS: readonly GlossaryView[] = ['public', 'command', 'forensic']
/** Terms about the AI model and the model comparison: never in Public (D17, critique F4). */
export const MODEL_ONLY_VIEWS: readonly GlossaryView[] = ['command', 'forensic']

export type GlossaryGroup = 'fire' | 'fire-weather' | 'official' | 'weather-models' | 'record' | 'flood' | 'map'

/** Section headings of the glossary page, in page order. */
export const GLOSSARY_GROUPS: readonly { id: GlossaryGroup; title: string }[] = [
  { id: 'fire', title: 'Fires and the spread model' },
  { id: 'fire-weather', title: 'Fire weather' },
  { id: 'official', title: 'Evacuations, and what kind of information it is' },
  { id: 'weather-models', title: 'Weather models' },
  { id: 'record', title: 'The forecast record and the scorecard' },
  { id: 'flood', title: 'Floods and rivers' },
  { id: 'map', title: 'The map and 3D' },
]

export interface OfficialDefinition {
  /** Who defines the word: shown as "Official definition: {issuer}". */
  issuer: string
  url: string
  /** The link's words when they are not "Official definition: {issuer}". */
  label?: string
  /** The issuer's own definition, word for word ("\n" where the issuer breaks the line), shown in data-verbatim. */
  quote?: string
  /** The day the quote was copied from `url` (YYYY-MM-DD). */
  quotedOn?: string
}

export interface GlossaryTerm {
  id: string
  name: string
  definition: string
  group: GlossaryGroup
  views: readonly GlossaryView[]
  /** Words in a sentence that stand for this term (lower case). */
  match: readonly string[]
  official?: OfficialDefinition
  /** The dotted term's tooltip when the definition's first sentence does not stand alone. */
  tip?: string
}

const NWCG_URL = 'https://www.nwcg.gov/publications/pms205'
const NWS_GLOSSARY_URL = 'https://forecast.weather.gov/glossary.php'
/** NWCG's glossary (PMS 205): confirmed on 2026-12-10 (503 twice, then 200 with its page). False drops the link from
 *  the nine NWCG terms (a link that fails is dropped, not guessed). */
export const NWCG_LINK_CHECKED = true
const NWCG: OfficialDefinition | undefined = NWCG_LINK_CHECKED ? { issuer: 'NWCG', url: NWCG_URL } : undefined
const nwsWord = (word: string): OfficialDefinition => ({ issuer: 'NWS', url: `${NWS_GLOSSARY_URL}?word=${word}` })
const OREGON_LEVELS: OfficialDefinition = {
  issuer: 'Oregon OEM',
  label: "Oregon's three levels: Oregon OEM",
  url: 'https://www.oregon.gov/oem/Documents/NR-052424-2024_Evacuation_Preparedness_Release_EN.pdf',
}

/** NWS glossary, "Red Flag Warning", copied 2026-12-10 (line breaks where the NWS page breaks the line). */
export const NWS_RED_FLAG_QUOTE =
  'A term used by fire-weather forecasters to call attention to limited weather conditions of particular importance that may result in extreme burning conditions. It is issued when it is an on-going event or the fire weather forecaster has a high degree of confidence that Red Flag criteria will occur within 24 hours of issuance. Red Flag criteria occurs whenever a geographical area has been in a dry spell for a week or two, or for a shorter period , if before spring green-up or after fall color, and the National Fire Danger Rating System (NFDRS) is high to extreme and the following forecast weather parameters are forecasted to be met:\n1) a sustained wind average 15 mph or greater\n2) relative humidity less than or equal to 25 percent and\n3) a temperature of greater than 75 degrees F.\nIn some states, dry lightning and unstable air are criteria. A Fire Weather Watch may be issued prior to the Red Flag Warning.'

/** NWS, "Red Flag Warnings & Fire Weather Watches" (weather.gov/safety/wildfire-ww), "Fire Weather Watch", copied
 *  2026-12-10. The NWS glossary itself has no entry for this term. */
export const NWS_FIRE_WEATHER_WATCH_QUOTE =
  'A Watch alerts land managers and the public that upcoming weather conditions could result in extensive wildland fire occurrence or extreme fire behavior. A watch means critical fire weather conditions are possible but not imminent or occurring.'

const all = ALL_VIEWS
const modelOnly = MODEL_ONLY_VIEWS

/** The 65 terms of PLAN-7 §6.5, in its order (the page groups them by `group`). */
export const GLOSSARY_TERMS: readonly GlossaryTerm[] = [
  // 1-19 fires and the spread model
  {
    id: 'perimeter',
    name: 'Perimeter',
    definition: 'The outline of a fire as an agency mapped it (often from an aircraft), with the time it was mapped.',
    group: 'fire',
    views: all,
    match: ['perimeter', 'perimeters'],
    official: NWCG,
  },
  {
    id: 'heat-detection',
    name: 'Satellite heat detection',
    definition: 'A spot where a satellite saw unusual heat. Each one covers a square of 375 m to 2 km, so it shows roughly where the fire burned, not its exact edge.',
    group: 'fire',
    views: all,
    match: ['satellite heat detections', 'satellite heat detection', 'heat detections', 'heat detection', 'detections'],
  },
  {
    id: 'fuels',
    name: 'Fuels',
    definition: 'The vegetation that can burn (grass, shrubs, timber, leaf litter), from the national LANDFIRE maps.',
    group: 'fire',
    views: all,
    match: ['fuels', 'fuel'],
    official: NWCG,
  },
  {
    id: 'spread-model',
    name: 'Spread model',
    definition: 'A computer simulation of how a fire grows with the wind, slope and fuels. Its output is experimental, not an observation and not an evacuation order.',
    group: 'fire',
    views: all,
    match: ['spread model', 'modeled spread', 'fire model'],
  },
  {
    id: 'ensemble',
    name: 'Ensemble',
    definition:
      'A computer simulation of how a fire grows with the wind, slope and fuels. The app runs it 31 to 51 times with slightly different weather (an ensemble) and shows how many runs reached each spot.',
    group: 'fire',
    views: all,
    match: ['ensemble', 'ensembles'],
    tip: 'The app runs the spread model 31 to 51 times with slightly different weather (an ensemble) and shows how many runs reached each spot.',
  },
  {
    id: 'model-run',
    name: 'Model run (member)',
    definition: 'One of the many simulations in an ensemble, each with slightly different weather.',
    group: 'fire',
    views: all,
    match: ['model runs', 'model run'],
  },
  {
    id: 'runs-reached',
    name: 'Runs that reached a spot',
    definition: 'How many of the model runs had the fire reach a spot by a given time, for example 9 of 31. It describes the model, not a certainty, and 0 is not an all-clear.',
    group: 'fire',
    views: all,
    match: ['runs that reached', 'share of model runs', 'share of runs'],
  },
  {
    id: 'arrival-time',
    name: 'Arrival time (P10, P50, P90)',
    definition: 'When 1 in 10, half, or 9 in 10 of the model runs had reached a spot.',
    group: 'fire',
    views: all,
    match: ['arrival times', 'arrival time', 'p10', 'p50', 'p90'],
  },
  {
    id: 'hindcast',
    name: 'Hindcast',
    definition: 'A forecast made afterwards for a past fire, from a past moment, to see how well the model would have done.',
    group: 'fire',
    views: all,
    match: ['hindcasts', 'hindcast'],
  },
  {
    id: 'observed-fire',
    name: 'Observed fire',
    definition: 'The area the app estimates had burned by the chosen time, rebuilt from satellite heat detections and mapped perimeters. An estimate, not a survey.',
    group: 'fire',
    views: all,
    match: ['observed fire'],
  },
  {
    id: 'modeled-area',
    name: 'Modeled area',
    definition: 'The square around the fire where the app has terrain and fuels and runs the model. Outside it nothing is known: unknown, not low.',
    group: 'fire',
    views: all,
    match: ['modeled area', 'modelled area'],
  },
  {
    id: 'rate-of-spread',
    name: 'Rate of spread',
    definition: "How fast the fire's edge moves, in chains per hour (1 chain is 66 ft, about 20 m).",
    group: 'fire',
    views: all,
    match: ['rate of spread'],
    official: NWCG,
  },
  {
    id: 'flame-length',
    name: 'Flame length',
    definition: "How long the flames at the fire's edge are in the model, a sign of how intense the fire is.",
    group: 'fire',
    views: all,
    match: ['flame lengths', 'flame length'],
    official: NWCG,
  },
  {
    id: 'crown-fire',
    name: 'Crown fire',
    definition: 'Fire that spreads through the tops of trees rather than along the ground.',
    group: 'fire',
    views: all,
    match: ['crown fires', 'crown fire', 'crowning'],
    official: NWCG,
  },
  {
    id: 'spotting',
    name: 'Spotting (embers)',
    definition: "Burning pieces carried ahead of the fire by the wind. The app's model does not simulate them.",
    group: 'fire',
    views: all,
    match: ['spotting', 'embers'],
    official: NWCG,
  },
  {
    id: 'containment',
    name: 'Containment',
    definition: "The share of a fire's edge that crews have secured, as the agency reports it. It does not say where the fire may still spread.",
    group: 'fire',
    views: all,
    match: ['containment', 'contained'],
    official: NWCG,
  },
  {
    id: 'ignition',
    name: 'Ignition',
    definition: 'Where and when a fire started, as the agency record or the earliest detections show it.',
    group: 'fire',
    views: all,
    match: ['ignition'],
  },
  {
    id: 'isochrone',
    name: 'Isochrones',
    definition: 'Lines joining places the fire reached at the same time.',
    group: 'fire',
    views: all,
    match: ['isochrones', 'isochrone'],
  },
  {
    id: 'burn-scar',
    name: 'Burn scar (dNBR)',
    definition: 'How much the ground changed after the fire, from Sentinel-2 satellite images before and after.',
    group: 'fire',
    views: all,
    match: ['burn scar', 'dnbr'],
  },
  // 20-24 fire weather
  {
    id: 'dead-fuel-moisture',
    name: 'Dead fuel moisture',
    definition: 'How much water dead grass, twigs and logs hold, worked out from the weather. Drier fuel burns more easily.',
    group: 'fire-weather',
    views: all,
    match: ['dead fuel moisture'],
    official: NWCG,
  },
  {
    id: 'live-fuel-moisture',
    name: 'Live fuel moisture',
    definition: 'How much water living plants hold. The app uses one value per run.',
    group: 'fire-weather',
    views: all,
    match: ['live fuel moisture'],
    official: NWCG,
  },
  {
    id: 'ffwi',
    name: 'Fire weather severity (FFWI)',
    definition: 'The Fosberg Fire Weather Index, 0 to 100, from wind, humidity and temperature. It describes the weather only, not fuels or the fire.',
    group: 'fire-weather',
    views: all,
    match: ['fosberg fire weather index', 'fire weather severity', 'ffwi'],
  },
  {
    id: 'red-flag-warning',
    name: 'Red Flag Warning',
    definition: 'In plain words: weather that lets fires spread fast is happening or about to happen. Issued by your local NWS office.',
    group: 'fire-weather',
    views: all,
    match: ['red flag warnings', 'red flag warning'],
    official: { issuer: 'NWS', url: `${NWS_GLOSSARY_URL}?word=red+flag+warning`, quote: NWS_RED_FLAG_QUOTE, quotedOn: '2026-12-10' },
  },
  {
    id: 'fire-weather-watch',
    name: 'Fire Weather Watch',
    definition: 'In plain words: such weather may happen in the next days.',
    group: 'fire-weather',
    views: all,
    match: ['fire weather watches', 'fire weather watch'],
    official: { issuer: 'NWS', url: 'https://www.weather.gov/safety/wildfire-ww', quote: NWS_FIRE_WEATHER_WATCH_QUOTE, quotedOn: '2026-12-10' },
    tip: 'In plain words: weather that lets fires spread fast may happen in the next days.',
  },
  // 25-31 evacuations and kinds of information
  {
    id: 'evacuation-order',
    name: 'Evacuation order',
    definition:
      'An official instruction from local officials to leave now. Terms differ by state: Oregon uses Levels 1 to 3, and Level 3 is "Go Now". The app shows each zone\'s own words with its issuer.',
    group: 'official',
    views: all,
    match: ['evacuation orders', 'evacuation order'],
    official: OREGON_LEVELS,
  },
  {
    id: 'evacuation-warning',
    name: 'Evacuation warning',
    definition:
      'An official message from local officials to get ready to leave. Terms differ by state: Oregon uses Levels 1 to 3 ("Be Ready", "Be Set", "Go Now"). The app shows each zone\'s own words.',
    group: 'official',
    views: all,
    match: ['evacuation warnings', 'evacuation warning'],
    official: OREGON_LEVELS,
  },
  {
    id: 'official',
    name: 'Official',
    definition: 'Information from an agency (NWS, CAL FIRE, local officials), shown word for word with its issuer, its own times and a link.',
    group: 'official',
    views: all,
    match: ['official'],
  },
  {
    id: 'measured',
    name: 'Measured',
    definition: 'A reading from an instrument, such as a satellite or a river gauge, with the time it was taken.',
    group: 'official',
    views: all,
    match: ['measured'],
  },
  {
    id: 'estimate',
    name: 'Estimate',
    definition: 'Something the app works out from measurements, such as the observed fire area.',
    group: 'official',
    views: all,
    match: ['estimate'],
  },
  {
    id: 'model-output',
    name: 'Model output',
    definition: 'Something a computer model calculated. Experimental here, never advice on when to leave.',
    group: 'official',
    views: all,
    match: ['model output'],
  },
  {
    id: 'data-age',
    name: 'How old',
    definition: 'The time data was measured or issued. It can be hours or days before now.',
    group: 'official',
    views: all,
    match: ['data age'],
  },
  // 32-45 weather models
  {
    id: 'weather-model',
    name: 'Weather model',
    definition: 'A computer program that forecasts the weather.',
    group: 'weather-models',
    views: all,
    match: ['weather models', 'weather model'],
  },
  {
    id: 'physics-model',
    name: 'Physics-based weather model',
    definition: 'A weather model that computes the weather from the equations of air and water.',
    group: 'weather-models',
    views: modelOnly,
    match: ['physics-based weather models', 'physics-based weather model', 'physics-based'],
  },
  {
    id: 'ai-weather-model',
    name: 'AI weather model',
    definition: 'A weather model trained on decades of past weather instead of solving the equations step by step. Another model, experimental here.',
    group: 'weather-models',
    views: modelOnly,
    match: ['ai weather models', 'ai weather model', 'ai model'],
  },
  {
    id: 'grid-box',
    name: 'Grid box',
    definition: 'The square a weather model treats as one place, 3 to 25 km wide in this app. A canyon wind is smaller than a box.',
    group: 'weather-models',
    views: all,
    match: ['grid boxes', 'grid box'],
  },
  {
    id: 'anchoring',
    name: 'Anchoring',
    definition: "Shifting each weather run onto NOAA's 3 km forecast for the first hours, so all runs start from the sharper picture.",
    group: 'weather-models',
    views: all,
    match: ['anchoring', 'anchored'],
  },
  {
    id: 'hrrr',
    name: 'HRRR',
    definition: "NOAA's High-Resolution Rapid Refresh, a 3 km weather model updated every hour.",
    group: 'weather-models',
    views: all,
    match: ['hrrr'],
  },
  {
    id: 'rrfs',
    name: 'RRFS',
    definition: "NOAA's Rapid Refresh Forecast System, a newer 3 km weather model in service since November 2026.",
    group: 'weather-models',
    views: all,
    match: ['rrfs'],
  },
  {
    id: 'gfs',
    name: 'GFS',
    definition: "NOAA's Global Forecast System. Its ensemble has 31 runs.",
    group: 'weather-models',
    views: all,
    match: ['gfs'],
  },
  {
    id: 'ecmwf',
    name: 'ECMWF',
    definition: 'The European Centre for Medium-Range Weather Forecasts. It runs the IFS (physics-based) and AIFS (AI) weather models.',
    group: 'weather-models',
    views: modelOnly,
    match: ['ecmwf'],
  },
  {
    id: 'aifs',
    name: 'AIFS',
    definition: "ECMWF's AI weather model. Its ensemble has 51 runs in boxes of about 25 km.",
    group: 'weather-models',
    views: modelOnly,
    match: ['aifs'],
  },
  {
    id: 'relative-humidity',
    name: 'Relative humidity',
    definition: 'How close the air is to holding all the water it can, in percent. Low humidity dries fuels.',
    group: 'fire-weather',
    views: all,
    match: ['relative humidity', 'humidity'],
    official: nwsWord('relative+humidity'),
  },
  {
    id: 'gust',
    name: 'Gust',
    definition: 'A short burst of wind stronger than the average wind.',
    group: 'fire-weather',
    views: all,
    match: ['gusts', 'gust'],
    official: nwsWord('gust'),
  },
  {
    id: 'model-disagreement',
    name: 'Model disagreement',
    definition: 'When weather models forecast different values for the same day. It means the day is uncertain.',
    group: 'weather-models',
    views: modelOnly,
    match: ['model disagreement'],
  },
  {
    id: 'in-testing',
    name: 'In testing (not yet scored)',
    definition:
      'A new model\'s forecasts are saved and checked before it is used normally. "Not yet scored" means there are not enough checked forecasts yet.',
    group: 'weather-models',
    views: modelOnly,
    match: ['in testing', 'not yet scored'],
  },
  // 46-52 the forecast record and the scorecard
  {
    id: 'forecast-record',
    name: 'Forecast record (ledger)',
    definition: "The app's saved copy of each forecast as it was shown, kept so it can be checked later.",
    group: 'record',
    views: all,
    match: ['forecast record', 'ledger'],
  },
  {
    id: 'scorecard',
    name: 'Scorecard',
    definition: 'The page that shows how past forecasts compared with what happened.',
    group: 'record',
    views: all,
    match: ['scorecard'],
  },
  {
    id: 'back-test',
    name: 'Back-test',
    definition: 'A test of the model on past events, made afterwards.',
    group: 'record',
    views: all,
    match: ['back-tests', 'back-test'],
  },
  {
    id: 'tuned-here',
    name: 'Tuned here',
    definition: "The model's settings were adjusted on this region's fires, so its score there is a best case.",
    group: 'record',
    views: all,
    match: ['tuned here'],
  },
  {
    id: 'growth-overlap',
    name: 'Overlap of new growth',
    definition: 'The score the fire tests use: 0 means the forecast and the real new burned area do not overlap, 1 means they match exactly.',
    group: 'record',
    views: all,
    match: ['overlap of new growth'],
  },
  {
    id: 'too-few',
    name: 'Too few to say',
    definition: 'Not enough checked forecasts for a fair number.',
    group: 'record',
    views: all,
    match: ['too few to say'],
  },
  {
    id: 'model-card',
    name: 'Model card',
    definition: 'A short sheet about a model: who makes it, what goes in, what it was tested on, and where it is known to fail.',
    group: 'record',
    views: all,
    match: ['model cards', 'model card'],
  },
  // 53-61 floods
  {
    id: 'nws-product',
    name: 'NWS flood product',
    definition:
      'A flood message from the National Weather Service: a Warning (flooding is happening or about to), a Watch (flooding is possible), an Advisory (minor flooding) or a statement that updates one of them.',
    group: 'flood',
    views: all,
    match: ['nws flood products', 'nws flood product', 'nws products', 'nws product'],
    official: { issuer: 'NWS', url: NWS_GLOSSARY_URL },
  },
  {
    id: 'river-gauge',
    name: 'River gauge, stage, flood stage',
    definition: 'A gauge measures the water level of a river (its stage, in feet). NWS sets levels for each gauge: action, minor, moderate and major flood stage.',
    group: 'flood',
    views: all,
    match: ['river gauges', 'river gauge', 'flood stage', 'gauges', 'gauge'],
    official: nwsWord('flood+stage'),
  },
  {
    id: 'river-forecast',
    name: 'River forecast, crest',
    definition: "The NWS forecast of a gauge's level for the next days; the crest is the highest level it forecasts.",
    group: 'flood',
    views: all,
    match: ['river forecasts', 'river forecast', 'crest'],
    official: nwsWord('crest'),
  },
  {
    id: 'hydrograph',
    name: 'Hydrograph',
    definition: "A chart of a river's level (or flow) over time: what was measured, then the forecast. The app calls it the river-level chart.",
    group: 'flood',
    views: all,
    match: ['hydrograph', 'river-level chart'],
  },
  {
    id: 'satellite-water',
    name: 'Water seen by satellite',
    definition: "Water mapped from a satellite image (NASA OPERA). It includes the river's normal water, and clouds or trees can hide flood water.",
    group: 'flood',
    views: all,
    match: ['water seen by satellite'],
  },
  {
    id: 'satellite-pass',
    name: 'Satellite pass',
    definition:
      "One image of the area, taken when a satellite flew over (every few days, at its own time). The flood's time steps go from pass to pass; nothing is drawn between two passes.",
    group: 'flood',
    views: all,
    match: ['satellite passes', 'satellite pass'],
  },
  {
    id: 'national-water-model',
    name: 'National Water Model',
    definition: "NOAA's computer model of the flow in every river reach. Model output, not an official forecast.",
    group: 'flood',
    views: all,
    match: ['national water model', 'nwm'],
  },
  {
    id: 'floodplain',
    name: 'Floodplain',
    definition: 'FEMA\'s map of the land with a 1 % chance of flooding in any year (the "100-year" floodplain). It is a planning map, not today\'s flood.',
    group: 'flood',
    views: all,
    match: ['floodplain'],
  },
  {
    id: 'estimated-depth',
    name: 'Estimated depth',
    definition: "How deep the mapped water might be, worked out from the height of the ground along the water's edge. Experimental, often off by a metre or more.",
    group: 'flood',
    views: all,
    match: ['estimated depth', 'estimated water depth'],
  },
  // 62-65 the map and 3D
  {
    id: 'height-above-river',
    name: 'Height above the river',
    definition: 'How high the ground is above the nearest river channel, from the terrain alone. It shows low ground, not flooding: it is not a flood map.',
    group: 'map',
    views: all,
    match: ['height above the river'],
  },
  {
    id: 'height-boost',
    name: 'Height boost',
    definition: 'In 3D, heights drawn several times taller than they are ("Height ×10"), so low ground shows in flat places. Distances stay true.',
    group: 'map',
    views: all,
    match: ['height boost'],
  },
  {
    id: 'terrain-3d',
    name: 'Terrain, 3D',
    definition: 'The shape of the ground (from USGS elevation data). In 3D the map is tilted so hills and valleys show.',
    group: 'map',
    views: all,
    match: ['terrain'],
  },
  {
    id: 'basemap',
    name: 'Basemap',
    definition: 'The background map: dark, roads, or aerial photos.',
    group: 'map',
    views: all,
    match: ['basemap'],
  },
]

const BY_ID: ReadonlyMap<string, GlossaryTerm> = new Map(GLOSSARY_TERMS.map((t) => [t.id, t]))

/** The term with this id, whatever the view (null for an unknown id). */
export function glossaryTerm(id: string | null | undefined): GlossaryTerm | null {
  return id ? (BY_ID.get(id) ?? null) : null
}

/** Whether a term is listed in this view (D17). */
export function termInView(term: GlossaryTerm, view: GlossaryView): boolean {
  return term.views.includes(view)
}

/** The terms listed in a view, in plan order. */
export function termsForView(view: GlossaryView): GlossaryTerm[] {
  return GLOSSARY_TERMS.filter((t) => termInView(t, view))
}

/** The term with this id when it is listed in this view, else null (a hidden id opens the page at its top). */
export function visibleTerm(id: string | null | undefined, view: GlossaryView): GlossaryTerm | null {
  const t = glossaryTerm(id)
  return t && termInView(t, view) ? t : null
}

/** The first sentence of a text: up to the first . ! or ? (after an optional closing quote or bracket) that is
 *  followed by a space and a capital letter, a digit, an opening quote or bracket, or the end. */
export function firstSentence(text: string): string {
  const m = /^[\s\S]*?[.!?]["”')]?(?=\s+["“(A-Z0-9]|\s*$)/.exec(text)
  return (m ? m[0] : text).trim()
}

/** The dotted term's tooltip: the term's own tip, else the first sentence of its definition. */
export function termTip(term: GlossaryTerm): string {
  return term.tip ?? firstSentence(term.definition)
}

/** The words of the page's official link ("Official definition: {issuer}"). */
export function officialLinkText(o: OfficialDefinition): string {
  return officialLink(o.issuer, o.label)
}

/** Search: a term matches when its name, definition, match words or (in a view where it is listed) its official
 *  quote contain every word of the query (case and accents ignored). */
export function searchTerms(terms: readonly GlossaryTerm[], q: string): GlossaryTerm[] {
  const words = fold(q).split(/\s+/).filter(Boolean)
  if (!words.length) return [...terms]
  return terms.filter((t) => {
    const hay = fold([t.name, t.definition, t.match.join(' '), t.official?.quote ?? ''].join(' '))
    return words.every((w) => hay.includes(w))
  })
}

function fold(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
}
