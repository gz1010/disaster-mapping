// The "In testing: not yet scored" tag (BRIEF-7 shadow first; models/status.ts TAG_TEXT) as a small grey chip with the
// model's dashed amber edge and its tip; focusable so a keyboard can reach the tip. Never green, never a verdict.
import type { StatusTag } from '../../models/registry'
import '../../styles/models.css'

export function TestingTag({ tag, className }: { tag: StatusTag; className?: string }) {
  return (
    <span className={`mdl-tag ${className ?? ''}`} data-tip={tag.tip} tabIndex={0}>
      {tag.text}
    </span>
  )
}
