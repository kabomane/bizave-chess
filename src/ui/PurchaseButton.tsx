import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Command } from '../storage/database'
import { useApp } from './context'

export type PurchaseCommand = Command & { name: 'buy' | 'buySet' | 'offer' | 'marketBuy' | 'buyTheme' | 'buyTile' | 'buyTimer' | 'buyIncrement' }
const CONFIRMATION_DURATION = 1_000

export function PurchaseButton({ command, className = 'btn ink block', disabled, label, note, onConfirmed, children }: {
  command: PurchaseCommand
  className?: string
  disabled?: boolean
  label?: string
  note?: ReactNode
  onConfirmed?: () => void
  children: ReactNode
}) {
  const { busy, run } = useApp()
  const [pending, setPending] = useState(false)
  const [confirmation, setConfirmation] = useState<{ number: number; finish?: () => void }>()
  const purchases = useRef(0)
  const repeatable = command.name === 'buy' || command.name === 'buySet' || command.name === 'buyTile' ||
    command.name === 'buyTimer' || command.name === 'buyIncrement'
  const locked = busy || disabled || pending || (!!confirmation && !repeatable)

  useEffect(() => {
    if (!confirmation) return
    const timer = window.setTimeout(() => {
      setConfirmation(undefined)
      confirmation.finish?.()
    }, CONFIRMATION_DURATION)
    return () => window.clearTimeout(timer)
  }, [confirmation])

  async function buy() {
    if (locked) return
    setPending(true)
    const result = await run(command)
    setPending(false)
    if (result.changed) setConfirmation({ number: ++purchases.current, finish: onConfirmed })
  }

  return <>
    <button type="button" className={className + ' purchase-button'} data-confirmed={!!confirmation}
      disabled={locked} onClick={() => void buy()}
      aria-label={confirmation && !repeatable ? 'Achat confirmé' : label} aria-busy={pending || undefined}>
      <span className="purchase-label">
        <span className="purchase-price">{children}</span>
        <span className="purchase-confirmation" key={confirmation?.number} aria-hidden="true">
          <svg viewBox="0 0 16 16" fill="none"><path d="m3 8 3 3 7-7" /></svg>
          Acheté
        </span>
      </span>
    </button>
    <span className="sr-only" role="status">{confirmation ? 'Achat confirmé' : ''}</span>
    {!pending && !confirmation && note}
  </>
}
