// The frame of a full page (brief 7, PLAN-7 §5.2 and §5.6): a sticky 52 px header with the back button ("Back to the
// map", "Back to 3D" in Forensic, "Back" on phones; 44 px tall) and the page title as the h1, which takes focus when
// the page opens; a scrolling body (max-width 880 px, 16 px gutters on phones); and the footer with the two fixed lines
// every view keeps. Esc and the back button close the page (state/page.ts closePage). Each page (ui/page/pages.ts)
// renders its own PageFrame with its title. Styles: styles/page.css.
import { ArrowLeft } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { closePage } from '../../state/page'
import { useWorkspace } from '../../state/workspace'
import { FixedCopy } from '../shell/FixedCopy'
import { NOT_ALL_CLEAR } from '../shell/fixedCopyText'
import { NARROW_QUERY, useMediaQuery } from '../shell/hooks'
import { BACK_SHORT, BACK_TIP, backLabel, PAGE_TITLE_ID } from './pageText'
import '../../styles/page.css'

export function PageFrame({ title, subtitle, children }: { title: string; subtitle?: ReactNode; children?: ReactNode }) {
  const workspace = useWorkspace((s) => s.workspace)
  const narrow = useMediaQuery(NARROW_QUERY)
  const h1 = useRef<HTMLHeadingElement | null>(null)
  const label = backLabel(workspace)
  useEffect(() => {
    h1.current?.focus({ preventScroll: true })
  }, [title])
  return (
    <div className="page-frame">
      <header className="page-hdr">
        <button type="button" className="page-back" onClick={closePage} aria-label={narrow ? label : undefined} data-tip={BACK_TIP} data-page-back="">
          <ArrowLeft size={18} aria-hidden="true" />
          <span>{narrow ? BACK_SHORT : label}</span>
        </button>
        <h1 className="page-title" id={PAGE_TITLE_ID} tabIndex={-1} ref={h1}>
          {title}
        </h1>
      </header>
      <div className="page-body">
        {subtitle ? <p className="page-subtitle">{subtitle}</p> : null}
        {children}
      </div>
      <footer className="page-foot">
        <FixedCopy variant="pill" extra={NOT_ALL_CLEAR} className="page-fixed" />
      </footer>
    </div>
  )
}
