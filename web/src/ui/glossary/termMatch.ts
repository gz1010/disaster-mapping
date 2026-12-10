// Finding glossary words in a sentence (brief 7, PLAN-7 §6.5; ui/glossary/withTerms.tsx). Pure: the sentence is cut
// into plain text and term pieces. Each term is marked once, at its first occurrence; longer words win over shorter
// ones that start at the same place ("heat detections" before "detections"), and a word is matched whole ("officials"
// is not "official", "gfs025" is not "GFS"). Terms not listed in the view are left as plain text (D17).
import { GLOSSARY_TERMS, termInView, type GlossaryTerm, type GlossaryView } from './glossaryTerms'

export type TermPiece = string | { id: string; text: string }

export interface TermMatchOptions {
  /** The view whose terms are marked (the six model-only terms are not marked in Public). */
  view: GlossaryView
  /** Term ids never marked (a definition does not link to itself). */
  exclude?: readonly string[]
  /** Term ids already marked: pass one set to several calls to mark each term once across a block. */
  used?: Set<string>
}

const PHRASE_TO_ID: ReadonlyMap<string, string> = (() => {
  const m = new Map<string, string>()
  for (const t of GLOSSARY_TERMS) for (const w of t.match) if (!m.has(w)) m.set(w, t.id)
  return m
})()

const TERM_BY_ID: ReadonlyMap<string, GlossaryTerm> = new Map(GLOSSARY_TERMS.map((t) => [t.id, t]))

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** One pattern for every match word, longest first, whole words only (letters, digits and hyphens join a word). */
const PATTERN = new RegExp(
  `(?<![\\p{L}\\p{N}-])(?:${[...PHRASE_TO_ID.keys()]
    .sort((a, b) => b.length - a.length)
    .map(escape)
    .join('|')})(?![\\p{L}\\p{N}-])`,
  'giu',
)

/** The term a matched word stands for (any case), or null. */
export function termIdOfWord(word: string): string | null {
  return PHRASE_TO_ID.get(word.toLowerCase()) ?? null
}

/** Cut `text` into plain text and term pieces. */
export function matchTerms(text: string, opts: TermMatchOptions): TermPiece[] {
  const used = opts.used ?? new Set<string>()
  const exclude = new Set(opts.exclude ?? [])
  const out: TermPiece[] = []
  let last = 0
  PATTERN.lastIndex = 0
  for (let m = PATTERN.exec(text); m; m = PATTERN.exec(text)) {
    const id = termIdOfWord(m[0])
    const term = id ? TERM_BY_ID.get(id) : undefined
    if (!id || !term || used.has(id) || exclude.has(id) || !termInView(term, opts.view)) continue
    if (m.index > last) out.push(text.slice(last, m.index))
    out.push({ id, text: m[0] })
    used.add(id)
    last = m.index + m[0].length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}
