// Words of the model comparison, the official fire-weather block and the model outlook (brief 7, PLAN-7 §6.2, verbatim;
// CONTRACT §18.6). Model names come from models/labels.ts and from the answers (registry labels); the tag and its tips
// from models/status.ts. Rules: plain English; model output named experimental; never "safe" or "low risk"; never
// "better", "smarter", "advanced" or "more accurate" about a model; official text stays verbatim in its own block, and
// zero (or no alert) is never an all-clear. modelCopy.test.ts guards these words.
import type { CompareVariable } from '../../api/types'

// ------------------------------------------------------------------------------------------- the comparison panel

export const COMPARE_TITLE = 'Do the weather models agree?'
export const COMPARE_SUBTITLE = 'Experimental model output at the fire from several weather models. Not an official forecast.'
/** Under the disclosure's title (D14): opening the panel is the choice. */
export const COMPARE_TAG_LINE = 'Includes ECMWF AIFS, in testing: not yet scored'
/** The AI group's header (D14). */
export const AI_GROUP_HEADER = 'AI model · In testing: not yet scored'
export const PHYSICS_GROUP_HEADER = 'Physics-based models'

export const LEGEND_BAND = "Band: the middle 80 % of a model's runs (10th to 90th percentile). Line: the middle run."
export const LEGEND_THIN = "Thin line: NOAA's 3 km model for the hours it covers."
export const COMPARE_CAPTION =
  "These models see the land in boxes of 3 to 25 km, so canyon and ridge winds are not in them. The fire forecast shifts its runs onto NOAA's 3 km model for the first hours; this chart shows each model's own values before that shift."

/** The thresholds line; `times` is sample_hours_utc in the fire's zone ("4 AM, 10 AM, 4 PM and 10 PM PST"). */
export const thresholdsLine = (times: string): string =>
  `Models are said to disagree on a day when their middle values differ by at least 3 m/s (7 mph) of wind, 10 points of humidity or 3 °C (5 °F). They are compared at the four times of day that every model computes (${times}).`

export type CompareChartVariable = CompareVariable | 'rain'
export const VARIABLE_LABEL: Record<CompareChartVariable, string> = { wind: 'Wind', rh: 'Humidity', temp: 'Temperature', rain: 'Rain' }
/** The variable's name inside a day sentence ("the models disagree on wind and humidity"). */
export const VARIABLE_WORD: Record<CompareVariable, string> = { wind: 'wind', rh: 'humidity', temp: 'temperature' }
/** "Middle wind", "Middle humidity", "Middle temperature" (the day sentence's second part). */
export const MIDDLE_WORD: Record<CompareVariable, string> = { wind: 'Middle wind', rh: 'Middle humidity', temp: 'Middle temperature' }

/** "{Weekday, Mon D}: the models disagree on {vars}. Middle wind: AI model {a}, physics-based models {b}. Treat this day
 *  as uncertain." `vars` joined with "and"; the "Middle …" part names the first disagreeing variable with its unit. */
export const dayDisagree = (day: string, vars: CompareVariable[], first: CompareVariable, ai: string, physics: string): string =>
  `${day}: the models disagree on ${joinAnd(vars.map((v) => VARIABLE_WORD[v]))}. ${MIDDLE_WORD[first]}: AI model ${ai}, physics-based models ${physics}. Treat this day as uncertain.`
export const dayClose = (day: string): string => `${day}: the models' middle values are close. Models can agree and still be wrong.`
export const dayIncomplete = (day: string): string => `${day}: not every model covers this day, so they cannot be compared.`

export const modelUnavailable = (label: string): string => `${label}: no data could be fetched just now.`
export const COMPARE_LOADING = 'Loading the weather models…'
export const COMPARE_ERROR = 'The weather models could not be loaded. Try again later.'
export const TRY_AGAIN = 'Try again'
export const SHOW_TABLE = 'Show as table'
export const SHOW_CHART = 'Show as chart'
export const OPEN_METEO_LINE = 'Weather data by Open-Meteo.com'
/** The days list's heading under the chart. */
export const DAYS_HEADING = 'Day by day'
/** The hour the chart and the table start at, in the table's caption. */
export const TABLE_CAPTION = 'Middle run (10th to 90th percentile) of each model, every 6 hours, in the fire’s time zone.'

// ------------------------------------------------------------------------------------------- the official block

export const OFFICIAL_TITLE = 'Official fire weather (National Weather Service)'
export const OFFICIAL_NONE = 'No NWS fire weather alert is listed for this area right now. That is not an all-clear: check your local NWS office.'
export const OFFICIAL_NONE_LINK = { text: 'weather.gov', href: 'https://www.weather.gov/' } as const
export const OFFICIAL_ERROR = 'NWS fire weather alerts could not be loaded just now.'
export const OFFICIAL_LOADING = 'Checking NWS fire weather alerts…'

// ------------------------------------------------------------------------------------------- the model outlook

export const OUTLOOK_TITLE = 'Model fire-weather outlook (experimental)'
export const OUTLOOK_SUBTITLE = 'Next 10 days in the wider area around the fire (25 km boxes). Model output, not an NWS forecast.'
export const OUTLOOK_SWITCH = 'Show ECMWF AIFS (In testing: not yet scored)'
export const OUTLOOK_SWITCH_TIP = "Adds the AI weather model's row. Another model, experimental."
export const outlookCell = (k: number, n: number): string => `${k} of ${n} runs`
export const ffwiLine = (v: string): string => `Highest fire weather severity (middle run): ${v} of 100`
export const OUTLOOK_LEGEND =
  'A run counts on a day when it has at least one hour with humidity at or below 15 % and wind at or above 15 mph (24 km/h) at the same time.'
/** Shown with the AIFS row (F7). */
export const OUTLOOK_LEGEND_AIFS = 'ECMWF AIFS computes every 6 hours, so it can miss a short dry, windy spell between its steps.'
/** The second half of the zero wording: under the strip once when a zero cell is shown (the cell keeps "0 of {n} runs"). */
export const OUTLOOK_ZERO_NOTE = 'Not an all-clear: these models smooth out local winds and dryness.'
export const outlookZero = (n: number): string => `0 of ${n} runs. ${OUTLOOK_ZERO_NOTE}`
export const OUTLOOK_NO_DATA = 'No data for this day.'
export const OUTLOOK_LOADING = 'Loading the model outlook…'
export const OUTLOOK_ERROR = 'The model outlook could not be loaded. Try again later.'

/** "a", "a and b", "a, b and c". */
export function joinAnd(parts: string[]): string {
  if (parts.length <= 1) return parts[0] ?? ''
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
}
