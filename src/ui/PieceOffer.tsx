import type { PieceType } from '../chess/engine'
import { collectionRate, cost, isCollection, kingPrizes, NAMES, plasticPercent, resale, VARIANTS, type Variant } from '../game/config'
import { useApp } from './context'
import { FullScreen } from './FullScreen'
import { ActionError, formatCoins, malusText, percent, PieceArt, Price } from './primitives'
import { PurchaseButton, type PurchaseCommand } from './PurchaseButton'

export function PieceStage({ type, variant }: { type: PieceType; variant: Variant }) {
  return <div className="piece-stage" aria-hidden="true">
    <div className="piece-stage-light"><PieceArt type={type} variant={variant} /></div>
    <div className="piece-stage-dark"><PieceArt type={type} variant={variant} color="b" /></div>
  </div>
}

export function PieceFacts({ type, variant }: { type: PieceType; variant: Variant }) {
  const bonus = collectionRate(type, variant)
  const plastic = variant === 'plastique'
  const royal = type === 'k' && isCollection(variant) ? kingPrizes(variant) : undefined
  return <dl className="offer-facts">
    <div><dt>Valeur de la pièce</dt><dd><Price>{formatCoins(cost(type, variant))}</Price></dd></div>
    <div><dt>Revente directe</dt><dd><Price>{formatCoins(resale(type, variant))}</Price></dd></div>
    {bonus > 0 && <div><dt>Gains si elle survit</dt><dd className="num">{percent(bonus)}</dd></div>}
    {plastic && <div><dt>Malus plastique</dt><dd className="num neg">{malusText(plasticPercent(1))}</dd></div>}
    {royal && <>
      <div><dt>Prime de série</dt><dd className="num">+{royal[0]} à +{royal[4]}</dd></div>
      <div><dt>Défaite ou abandon</dt><dd>Finition perdue</dd></div>
    </>}
  </dl>
}

export function PieceOffer({ type, variant, price, source, unavailable, close, command }: {
  type: PieceType; variant: Variant; price: number; source: string; unavailable?: string; close: () => void; command: PurchaseCommand
}) {
  const { coinBalance, error } = useApp()
  const shortfall = Math.max(0, price - coinBalance)
  const note = unavailable ? !error && <ActionError>{unavailable}</ActionError> :
    shortfall > 0 && <p className="action-note">Il te manque {formatCoins(shortfall)} jetons.</p>
  return <FullScreen title={NAMES[type] + ' ' + VARIANTS[variant].material} close={close} wide>
    <div className="detail-layout">
      <PieceStage type={type} variant={variant} />
      <div className="detail-copy">
        <p className="detail-meta">{source}<span className={'rar ' + variant}>{VARIANTS[variant].rarity}</span></p>
        <PieceFacts type={type} variant={variant} />
        <PurchaseButton command={command} disabled={!!unavailable || shortfall > 0} onConfirmed={close} note={note}>
          Acheter <Price>{formatCoins(price)}</Price>
        </PurchaseButton>
      </div>
    </div>
  </FullScreen>
}
