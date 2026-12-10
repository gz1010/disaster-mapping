// The glossary page (brief 7, PLAN-7 §5.3 slot; ?page=glossary&term=<id>). Stub by web-foundations; web-glossary-cards
// fills it.
import { PageFrame } from '../page/PageFrame'

export const GLOSSARY_TITLE = 'Words explained'

export default function GlossaryPage() {
  return (
    <PageFrame title={GLOSSARY_TITLE} subtitle="Plain meanings of the words this map uses.">
      <p className="page-stub" data-tip="This page is being built. It will explain the words the map uses, from perimeter to ensemble.">
        This page is not ready yet.
      </p>
    </PageFrame>
  )
}
