// The scorecard page (brief 7, PLAN-7 §5.3 slot; ?page=scorecard). Stub by web-foundations; web-scorecard fills it.
import { PageFrame } from '../page/PageFrame'

export const SCORECARD_TITLE = 'Scorecard'
export const SCORECARD_SUBTITLE = 'Tests of past forecasts. Not a statement about any place today.'

export default function ScorecardPage() {
  return (
    <PageFrame title={SCORECARD_TITLE} subtitle={SCORECARD_SUBTITLE}>
      <p className="page-stub" data-tip="This page is being built. It will list how past forecasts compared with what happened.">
        This page is not ready yet.
      </p>
    </PageFrame>
  )
}
