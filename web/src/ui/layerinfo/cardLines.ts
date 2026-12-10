// The card's lines as text and dotted-word pieces (brief 7, PLAN-7 §6.5; ui/layerinfo/LayerInfoCard.tsx shows them).
// Pure: one local Set per card marks each glossary word once across its three lines (never a Set shared between child
// renders, which StrictMode runs twice); the six model-only words stay plain in Public (D17).
import type { GlossaryView } from '../glossary/glossaryTerms'
import { matchTerms, type TermPiece } from '../glossary/termMatch'
import { howOldLine, howToRead, LINE_LABELS } from './howToRead'
import type { LayerInfoKey } from './layerInfoKeys'

export interface CardLine {
  key: 'is' | 'isNot' | 'howOld'
  label: string
  text: string
  pieces: TermPiece[]
}

/** The three lines (Is, Is not, How old + "Shown: {time}." when known), each glossary word marked once in the card. */
export function cardLines(layer: LayerInfoKey, shown: string | null | undefined, view: GlossaryView): CardLine[] {
  const h = howToRead(layer)
  const used = new Set<string>()
  const lines: Omit<CardLine, 'pieces'>[] = [
    { key: 'is', label: LINE_LABELS.is, text: h.is },
    { key: 'isNot', label: LINE_LABELS.isNot, text: h.isNot },
    { key: 'howOld', label: LINE_LABELS.howOld, text: howOldLine(h.howOld, shown) },
  ]
  return lines.map((l) => ({ ...l, pieces: matchTerms(l.text, { view, used }) }))
}

/** The glossary word in a row's name ("Mapped perimeters" → perimeter), if any in this view. */
export function cardTermOf(label: string, view: GlossaryView): string | null {
  for (const p of matchTerms(label, { view })) if (typeof p !== 'string') return p.id
  return null
}
