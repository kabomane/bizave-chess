import { useState } from 'react'
import type { PieceType } from '../chess/engine'
import { cost, NAMES, plasticPercent, resale, setPrice, TYPES, VARIANTS, type StandardVariant } from '../game/config'
import { merchant, reserve } from '../game/economy'
import { Header, useApp, type ShopTab } from '../ui/context'
import { FullScreen } from '../ui/FullScreen'
import { PieceOffer, PieceStage } from '../ui/PieceOffer'
import { Coin, duration, formatCoins, Icon, malusText, PieceArt, Price } from '../ui/primitives'
import { PurchaseButton } from '../ui/PurchaseButton'
import { BoardThemes } from './BoardThemes'
import { Marketplace, MarketSelling } from './Marketplace'
import { TileShop } from './TileShop'
import { TimerShop } from './TimerShop'

const pieceShops: [ShopTab, string][] = [['atelier', 'Atelier'], ['marchand', 'Marchand'], ['marketplace', 'Marketplace']]
const saleShops: [ShopTab, string][] = [['annonces', 'Marketplace'], ['revente', 'Revente directe']]

export function Shop() {
  const { shop, go, merchantHasNews } = useApp()
  const selling = shop === 'annonces' || shop === 'revente'
  const buyingPieces = pieceShops.some(([tab]) => shop === tab)

  return <div className="shop-page">
    <Header><h1 className="title">Boutique</h1></Header>
    <div className="shop-layout">
      <div className="shop-navigation">
        <div className="seg two shop-modes" role="group" aria-label="Mode de la boutique">
          <button type="button" className={!selling ? 'on' : ''} aria-pressed={!selling} onClick={() => { if (selling) go('shop', 'atelier') }}>Acheter</button>
          <button type="button" className={selling ? 'on' : ''} aria-pressed={selling} onClick={() => { if (!selling) go('shop', 'annonces') }}>Vendre</button>
        </div>
        {!selling && <div className="shop-departments" role="group" aria-label="Rayons de la boutique">
          <button type="button" aria-pressed={buyingPieces} onClick={() => { if (!buyingPieces) go('shop', 'atelier') }}>Pièces</button>
          <button type="button" aria-pressed={shop === 'echiquiers'} onClick={() => go('shop', 'echiquiers')}>Skins</button>
          <button type="button" aria-pressed={shop === 'dalles'} onClick={() => go('shop', 'dalles')}>Dalles</button>
          <button type="button" aria-pressed={shop === 'chronometres'} onClick={() => go('shop', 'chronometres')}>Chronos</button>
        </div>}
      </div>
      <div className="shop-content">
        {(buyingPieces || selling) && <div className={'seg shop-channels' + (selling ? ' two' : '')} role="group" aria-label={selling ? 'Canaux de vente' : 'Vendeurs de pièces'}>
          {(selling ? saleShops : pieceShops).map(([tab, label]) => <button type="button" key={tab} className={tab === shop ? 'on' : ''} aria-pressed={tab === shop}
            onClick={() => { if (tab !== shop) go('shop', tab) }}>
            {label}{tab === 'marchand' && merchantHasNews && <i className="new" aria-label="Nouvelles offres" />}
          </button>)}
        </div>}
        {shop === 'atelier' && <Workshop />}
        {shop === 'marchand' && <Merchant />}
        {shop === 'marketplace' && <Marketplace />}
        {shop === 'annonces' && <MarketSelling />}
        {shop === 'revente' && <DirectResale />}
        {shop === 'echiquiers' && <BoardThemes />}
        {shop === 'dalles' && <TileShop />}
        {shop === 'chronometres' && <TimerShop />}
      </div>
    </div>
  </div>
}

function Workshop() {
  const { save, coinBalance } = useApp()
  const available = reserve(save)
  const ranges: [StandardVariant, string][] = [['bois', ''], ['plastique', malusText(plasticPercent(1)) + ' par pièce engagée']]
  return <div className="workshop-ranges">
    {ranges.map(([variant, note]) => {
      const fullPrice = setPrice(variant)
      return <section className="shop-range" key={variant} aria-label={VARIANTS[variant].name}>
        <div className="sec"><h3>{VARIANTS[variant].name}</h3>{note && <span className="muted text-[13px]">{note}</span>}</div>
        <div className="list">
          {TYPES.map(type => {
            const price = cost(type, variant)
            return <div className="row" key={type}>
              <PieceArt type={type} variant={variant} size="m" />
              <div className="grow"><div className="t">{NAMES[type]}</div><div className="s">{available.filter(piece => piece.type === type && piece.variant === variant).length} en réserve</div></div>
              <PurchaseButton className="pricebtn num" command={{ name: 'buy', type, variant }} disabled={coinBalance < price}
                label={`Acheter ${NAMES[type]} ${VARIANTS[variant].material} · ${price} jetons`}>
                <Coin />{price}
              </PurchaseButton>
            </div>
          })}
          <div className="row workshop-set">
            <span className="pi m workshop-set-icon"><Icon name="kingOutline" /></span>
            <div className="grow"><div className="t">Set complet</div><div className="s">15 pièces</div></div>
            <PurchaseButton className="pricebtn num" command={{ name: 'buySet', variant }} disabled={coinBalance < fullPrice}
              label={`Acheter le set complet ${VARIANTS[variant].material} · ${fullPrice} jetons`}>
              <Coin />{fullPrice}
            </PurchaseButton>
          </div>
        </div>
      </section>
    })}
  </div>
}

type Offer = ReturnType<typeof merchant>['offers'][number]

function Merchant() {
  const { save, now, clearError } = useApp()
  const visit = merchant(save, now)
  const [selected, select] = useState<{ visit: number; offer: Offer } | null>(null)
  const close = () => select(null)
  const unavailable = selected && (selected.visit !== visit.visit || !visit.open || visit.bought.includes(selected.offer.index))

  return <section aria-label="Marchand itinérant">
    <div className="merch-hero"><h2 className="t">Le marchand itinérant</h2>
      <div className="timer"><Icon name="clock" /> {visit.open ? 'Repart' : 'Revient'} dans {duration(visit.remaining)}</div></div>
    {visit.open ? <div className="vitrine merchant-offers">{visit.offers.map(offer => {
      const sold = visit.bought.includes(offer.index)
      return <button type="button" className={`card offer ${sold ? 'sold' : ''}`} key={offer.index} disabled={sold}
        onClick={() => { clearError(); select({ visit: visit.visit, offer }) }}>
        {sold && <span className="sold-stamp">Vendu</span>}
        <div className="stage"><PieceArt type={offer.type} variant={offer.variant} /></div>
        <div className="n">{NAMES[offer.type]} <span className="font-medium italic">{VARIANTS[offer.variant].material}</span></div>
        <span className={'rar ' + offer.variant}>{VARIANTS[offer.variant].rarity}</span>
        <Price>{formatCoins(offer.price)}</Price>
      </button>
    })}</div> : <p className="empty">Boutique fermée. Le stock sera renouvelé à son retour.</p>}
    {selected && <PieceOffer {...selected.offer} source="Marchand itinérant" close={close}
      unavailable={unavailable ? 'Cette offre n’est plus disponible.' : undefined}
      command={{ name: 'offer', visit: selected.visit, index: selected.offer.index }} />}
  </section>
}

function DirectResale() {
  const { save, run, busy, clearError, pieceLabels } = useApp()
  const [selected, select] = useState<number | null>(null)
  const order: readonly PieceType[] = ['k', ...TYPES]
  const available = save.pieces.filter(piece => piece.status === 'reserve').sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type) || cost(b.type, b.variant) - cost(a.type, a.variant) || a.id - b.id)
  const piece = available.find(piece => piece.id === selected)
  const close = () => select(null)

  return <section aria-label="Revente directe">
    <p className="hint shop-intro">Revente à 50 % de la valeur, arrondie à l’unité inférieure.</p>
    {available.length ? <div className="list">{available.map(piece => <button type="button" className="row" key={piece.id}
      onClick={() => { clearError(); select(piece.id) }}>
      <PieceArt type={piece.type} variant={piece.variant} size="m" />
      <div className="grow"><div className="t">{NAMES[piece.type]}</div><div className="s">{[VARIANTS[piece.variant].name, pieceLabels.get(piece.id)].filter(Boolean).join(' · ')}</div></div>
      <Price>{formatCoins(resale(piece.type, piece.variant))}</Price>
    </button>)}</div> : <p className="empty">Ta réserve est vide.</p>}
    {piece && <FullScreen title={`Revendre ${NAMES[piece.type].toLowerCase()} ?`} close={close} wide>
      <div className="detail-layout">
        <PieceStage type={piece.type} variant={piece.variant} />
        <div className="detail-copy">
          <p className="detail-meta">{[VARIANTS[piece.variant].name, pieceLabels.get(piece.id)].filter(Boolean).join(' · ')}</p>
          <button type="button" className="btn ink block" disabled={busy}
            onClick={async () => { if ((await run({ name: 'sell', id: piece.id })).changed) close() }}>
            Vendre <Price>{formatCoins(resale(piece.type, piece.variant))}</Price>
          </button>
        </div>
      </div>
    </FullScreen>}
  </section>
}
