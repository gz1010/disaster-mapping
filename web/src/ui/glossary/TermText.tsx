// A sentence with its glossary words dotted (brief 7, PLAN-7 §6.5; ui/glossary/withTerms.tsx returns it). It reads the
// view, so the six model-only terms stay plain in Public (D17) and follow a switch of view.
//   - `exclude`: term ids never marked (a definition does not link to itself);
//   - `used`: one Set shared by several sentences of a block, so a term is marked once in the block;
//   - `inButton`: the text sits inside a <button> (Term.tsx: dotted spans instead of links).
import { Fragment } from 'react'
import { matchTerms } from './termMatch'
import { Term } from './Term'
import { useGlossaryView } from './glossaryView'

export function TermText({ text, exclude, used, inButton }: { text: string; exclude?: readonly string[]; used?: Set<string>; inButton?: boolean }) {
  const view = useGlossaryView()
  const pieces = matchTerms(text, { view, exclude, used })
  return (
    <>
      {pieces.map((p, i) =>
        typeof p === 'string' ? (
          <Fragment key={i}>{p}</Fragment>
        ) : (
          <Term key={i} id={p.id} inButton={inButton}>
            {p.text}
          </Term>
        ),
      )}
    </>
  )
}
