import { useState, type FormEvent } from 'react'
import type { PieceType } from '../chess/engine'
import { cost, MIN_KING_PRICE, NAMES, TYPES, VARIANTS, type Variant } from '../game/config'
import { npcMarketplace, validAskingPrice } from '../game/marketplace'
import { validLineup } from '../game/match'
import type { Piece } from '../game/model'
import { useApp } from '../ui/context'
import { FullScreen } from '../ui/FullScreen'
import { PieceFacts, PieceOffer, PieceStage } from '../ui/PieceOffer'
import { ActionError, formatCoins, PieceArt, Price, Section } from '../ui/primitives'

export function Marketplace() {
  const { save, now, clearError } = useApp()
  const [selected, select] = useState<ReturnType<typeof npcMarketplace>[number] | null>(null)
  const offers = npcMarketplace(save, now)
  const unavailable = selected && !offers.some(offer => offer.slot === selected.slot)
  const close = () => select(null)

  return <section aria-label="Offres du Marketplace">
    {offers.length ? <div className="list">{offers.map(offer => <MarketRow key={offer.slot}
      type={offer.type} variant={offer.variant} details={offer.trader} price={offer.price}
      onClick={() => { clearError(); select(offer) }} />)}</div> :
      <p className="empty list">Aucune annonce pour le moment.</p>}

    {selected && <PieceOffer {...selected} source={selected.trader} close={close}
      unavailable={unavailable ? 'Cette annonce n’est plus disponible.' : undefined}
      command={{ name: 'marketBuy', slot: selected.slot }} />}
  </section>
}

export function MarketSelling() {
  const { save, pieceLabels, run, busy, clearError } = useApp()
  const [selected, select] = useState<{ kind: 'withdraw'; id: string } | { kind: 'sell'; piece: Piece } | null>(null)
  const [showListings, setShowListings] = useState(false)
  const byId = new Map(save.pieces.map(piece => [piece.id, piece]))
  const listings = save.market.listings.flatMap(listing => {
    const piece = byId.get(listing.pieceId)
    return piece?.status === 'listed' ? [{ listing, piece }] : []
  })
  const order: readonly PieceType[] = ['k', ...TYPES]
  const available = save.pieces.filter(piece => piece.status === 'reserve').sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type) || a.id - b.id)
  const own = selected?.kind === 'withdraw' ? listings.find(({ listing }) => listing.id === selected.id) : undefined
  const close = () => select(null)

  return <section aria-label="Ventes du Marketplace">
    <details className="list market-listings" open={showListings} onToggle={event => setShowListings(event.currentTarget.open)}>
      <summary>Tes annonces <span className="muted num">{listings.length}</span></summary>
      {listings.length ? listings.map(({ listing, piece }) => <MarketRow key={listing.id} type={piece.type} variant={piece.variant}
        details={pieceLabels.get(piece.id) ?? ''} price={listing.price}
        onClick={() => { clearError(); select({ kind: 'withdraw', id: listing.id }) }} />) :
        <p className="empty">Aucune annonce en cours.</p>}
    </details>
    <Section title="Mettre en vente" />
    {available.length ? <div className="list">{available.map(piece => <MarketRow key={piece.id}
      type={piece.type} variant={piece.variant} details={[pieceLabels.get(piece.id), piece.origin].filter(Boolean).join(' · ')}
      onClick={() => { clearError(); select({ kind: 'sell', piece }) }} />)}</div> :
      <p className="empty list">Aucun exemplaire en réserve à mettre en vente.</p>}

    {own && <FullScreen title={NAMES[own.piece.type] + ' ' + VARIANTS[own.piece.variant].material} close={close} wide>
      <div className="detail-layout">
        <PieceStage type={own.piece.type} variant={own.piece.variant} />
        <div className="detail-copy">
          <p className="detail-meta">Ton annonce <Price>{formatCoins(own.listing.price)}</Price></p>
          <PieceFacts type={own.piece.type} variant={own.piece.variant} />
          <button type="button" className="btn line block" disabled={busy}
            onClick={async () => { if ((await run({ name: 'marketWithdraw', listingId: own.listing.id })).changed) close() }}>
            Retirer l’annonce
          </button>
        </div>
      </div>
    </FullScreen>}
    {selected?.kind === 'sell' && <ListingView key={selected.piece.id} piece={selected.piece} close={close} />}
  </section>
}

function MarketRow({ type, variant, details, price, onClick }: {
  type: PieceType; variant: Variant; details: string; price?: number; onClick: () => void
}) {
  return <button type="button" className="row market-offer" onClick={onClick}>
    <PieceArt type={type} variant={variant} size="m" />
    <div className="grow">
      <div className="t">{NAMES[type]} <span className="italic">{VARIANTS[variant].material}</span></div>
      {details && <div className="s">{details}</div>}
    </div>
    {price === undefined ? <span className="muted text-[13px]">Mettre en vente</span> : <Price className="market-price">{formatCoins(price)}</Price>}
  </button>
}

function ListingView({ piece, close }: { piece: Piece; close: () => void }) {
  const { save, run, busy, pieceLabels, clearError } = useApp()
  const reference = cost(piece.type, piece.variant)
  const [input, setInput] = useState(String(reference))
  const price = input.trim()
  const parsed = /^[0-9]+$/.test(price) ? Number(price) : Number.NaN
  const valid = validAskingPrice(parsed, piece.type)
  const willLeaveLineup = save.kingFinishId === piece.id || Object.values(validLineup(save)).includes(piece.id)
  const available = save.pieces.some(candidate => candidate.id === piece.id && candidate.status === 'reserve')

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!valid || !available || busy) return
    if ((await run({ name: 'marketList', pieceId: piece.id, price: parsed })).changed) close()
  }

  return <FullScreen title={'Vendre ' + NAMES[piece.type].toLowerCase() + ' ' + VARIANTS[piece.variant].material} close={close} wide>
    <div className="detail-layout">
      <PieceStage type={piece.type} variant={piece.variant} />
      <div className="detail-copy">
        <p className="detail-meta">{pieceLabels.get(piece.id)}{pieceLabels.has(piece.id) && ' · '}Valeur de référence <Price>{formatCoins(reference)}</Price></p>
        <form className="listing-form" onSubmit={publish}>
          <label className="market-price-label" htmlFor="market-asking-price">Prix de vente en jetons</label>
          <input className="market-price-input num" id="market-asking-price" type="text" inputMode="numeric"
            value={input} onChange={event => { setInput(event.target.value); clearError() }} autoComplete="off"
            aria-invalid={!valid} aria-describedby={!valid ? 'market-price-error' : undefined} />
          {!valid && <p className="action-note neg" id="market-price-error">{piece.type === 'k'
            ? `Indique un prix entier d’au moins ${MIN_KING_PRICE} jetons.` : 'Indique un nombre entier de jetons.'}</p>}
          {willLeaveLineup && <p className="action-note">Cet exemplaire sera retiré de ta composition.</p>}
          {!available && <ActionError>Cette pièce n’est plus disponible.</ActionError>}
          <button type="submit" className="btn ink block" disabled={!valid || !available || busy}>Publier l’annonce</button>
        </form>
      </div>
    </div>
  </FullScreen>
}
