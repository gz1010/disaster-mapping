// A sentence with its glossary words dotted (brief 7, PLAN-7 §6.5; ui/glossary/withTerms.tsx returns it). It reads the
// view, so the six model-only terms stay plain in Public (D17) and follow a switch of view.
//   - `exclude`: term ids never marked (a definition does not link to itself);
//   - several sentences that should mark each term once between them: render them in one component that calls
//     matchTerms() with one local Set (ui/layerinfo/LayerInfoCard.tsx), never a Set shared between child renders
//     (StrictMode renders a component twice);
//   - `inControl`: the text is a control's own name (a toggle row's label or button; Term.tsx: dotted spans with the
//     tooltip, the click stays the control's).
import { Fragment } from 'react'
import { matchTerms, type TermPiece } from './termMatch'
import { Term } from './Term'
import { useGlossaryView } from './glossaryView'

export function TermText({ text, exclude, inControl }: { text: string; exclude?: readonly string[]; inControl?: boolean }) {
  const view = useGlossaryView()
  return <TermPieces pieces={matchTerms(text, { view, exclude })} inControl={inControl} />
}

/** Pieces from matchTerms() as text and dotted terms. */
export function TermPieces({ pieces, inControl }: { pieces: readonly TermPiece[]; inControl?: boolean }) {
  return (
    <>
      {pieces.map((p, i) =>
        typeof p === 'string' ? (
          <Fragment key={i}>{p}</Fragment>
        ) : (
          <Term key={i} id={p.id} inControl={inControl}>
            {p.text}
          </Term>
        ),
      )}
    </>
  )
}
