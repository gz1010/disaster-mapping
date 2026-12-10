// withTerms(text) (brief 7, PLAN-7 §6.5; CONTRACT §18.4): the text with the first occurrence of each glossary word
// dotted (ui/glossary/Term.tsx: tooltip, click or Enter opens the glossary at that word). Terms not listed in the
// current view are left plain (D17), and so is any text inside a [data-verbatim] element: never call it on official
// words (they are shown word for word), and the Term guards it too.
// Options: `exclude` (term ids left plain), `used` (one Set across several calls marks each term once in a block),
// `inButton` (the text sits inside a <button>: dotted spans, not links).
import { createElement, type ReactNode } from 'react'
import { TermText } from './TermText'

export interface WithTermsOptions {
  exclude?: readonly string[]
  used?: Set<string>
  inButton?: boolean
}

export function withTerms(text: string, opts: WithTermsOptions = {}): ReactNode {
  if (!text) return text
  return createElement(TermText, { text, exclude: opts.exclude, used: opts.used, inButton: opts.inButton })
}
