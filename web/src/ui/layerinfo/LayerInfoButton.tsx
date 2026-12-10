// The "i" on a legend or layer row (brief 7, PLAN-7 §6.5, §5.5; CONTRACT §18.4): a small button after the row's name
// that opens the layer's card (ui/layerinfo/LayerInfoCard.tsx). Its name and tip say "How to read: {layer}". It sits
// outside the row's own control (never inside a <label> or a row's toggle button), and its click never reaches the row.
// Enter or Space opens the card, Esc closes it and focus comes back here. Its empty `title` keeps a row's own native
// tooltip (a legend row's <li title>) off the "i", which has the app's tip "How to read: {layer}" (review R5; HTML: an
// empty title says the ancestors' advisory text does not apply here).
import { Info } from 'lucide-react'
import { useCallback, useRef, useState, type MouseEvent } from 'react'
import { howToReadLabel } from './howToRead'
import { LayerInfoCard } from './LayerInfoCard'
import type { LayerInfoKey } from './layerInfoKeys'
import '../../styles/layerinfo.css'

export interface LayerInfoButtonProps {
  layer: LayerInfoKey
  /** The row's name for the layer: the card's title and the button's name. */
  label: string
  /** The layer's own time, formatted in the view's zone and clock; the card's "How old" line ends "Shown: {time}." */
  shown?: string | null
  className?: string
}

export function LayerInfoButton({ layer, label, shown, className }: LayerInfoButtonProps) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLButtonElement | null>(null)
  const close = useCallback(() => setOpen(false), [])
  const onClick = (e: MouseEvent<HTMLButtonElement>) => {
    // a chip, a row or a <label> around the row never sees the click
    e.stopPropagation()
    setOpen((o) => !o)
  }
  const name = howToReadLabel(label)
  return (
    <>
      <button
        ref={ref}
        type="button"
        className={`li-btn${open ? ' is-open' : ''}${className ? ` ${className}` : ''}`}
        aria-label={name}
        title=""
        aria-haspopup="dialog"
        aria-expanded={open}
        data-tip={open ? undefined : name}
        data-layer-info={layer}
        onClick={onClick}
      >
        <Info size={13} aria-hidden="true" />
      </button>
      {open && <LayerInfoCard layer={layer} label={label} shown={shown} anchor={ref} onClose={close} />}
    </>
  )
}
