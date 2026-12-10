// Odds you can count (brief 7, PLAN-7 §6.3; ui-ideas A1): every word of the odds dots, verbatim from the plan. Views and
// tests read them from here and never retype them. `{x}` are slots, filled with `fillCopy(text, { x })`
// (ui/shell/floodCopy.ts). Model output only: never in Public, never "safe" or "low risk", and zero is not an all-clear.

export const ODDS = {
  /** The dots' accessible name and the visible line under them (Command's More, the zero line's first part). */
  line: '{k} of {n} model runs reached this spot by {time}',
  /** Zero runs: said in full wherever the dots are, so an empty row never reads as an all-clear. */
  zero: '0 of {n} model runs reached this spot by {time}. Not an all-clear: the model does not simulate firefighting or embers, and outside the modeled area nothing is known.',
  /** The zero sentence's second part, alone under the dots where the readout's own sentence already gives the count. */
  zeroNote: 'Not an all-clear: the model does not simulate firefighting or embers, and outside the modeled area nothing is known.',
  /** Forensic's hover readout (short). */
  hover: '{k} of {n} runs by {time}',
  /** Forensic's hover readout at zero (short, still not an all-clear). */
  hoverZero: '0 of {n} runs by {time}. Not an all-clear.',
  /** The stops under the dots in Command's More: +24 h, +48 h (only with the run's count layers) and the end. */
  stop: '+{h} h',
  stopEnd: 'End ({h} h)',
  /** A stop's tooltip. */
  stopTip: 'Runs that had reached this spot {h} hours after the run started',
  /** The end stop's tooltip: the whole run. */
  stopEndTip: 'Runs that had reached this spot by the end of the run ({h} hours after it started)',
  /** The end stop's tooltip on a run without count layers (made before brief 7). */
  stopEndOlder: 'Counts before the end of the run need a newer run.',
  /** The stops' group name. */
  stopsLabel: 'Show the count at',
  /** The dots' row label for screen readers when there are stops (the line follows the chosen stop). */
  dotsRole: 'Model runs, one dot each',
} as const

/** The words of the odds line that are a dotted glossary term (PLAN-7 §6.5: the odds line, "model runs" → runs-reached). */
export const RUNS_WORDS = 'model runs'
export const RUNS_TERM = 'runs-reached'
