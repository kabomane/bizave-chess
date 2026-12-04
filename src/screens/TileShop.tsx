import { useState } from 'react'
import { TILE_CATALOG, TILE_FINISHES, TILE_MATERIALS, TILE_TONES, TILE_TONE_NAMES, tileFinishes, tileMaterials, type TileFinish, type TileId, type TileTone } from '../game/boardTiles'
import { TileSwatch } from '../ui/BoardTile'
import { useApp } from '../ui/context'
import { FullScreen } from '../ui/FullScreen'
import { formatCoins, Price } from '../ui/primitives'
import { PurchaseButton } from '../ui/PurchaseButton'

export function TileShop() {
  const { save, coinBalance, clearError } = useApp()
  const [tone, setTone] = useState<TileTone>('light')
  const [finish, setFinish] = useState<TileFinish>('classic')
  const [selected, select] = useState<TileId | null>(null)
  const stock = save.boardTiles.owned
  const tile = selected && TILE_CATALOG[selected]

  return <section aria-label="Dalles d’échiquier">
    <div className="tile-shop-heading">
      <div><h2 className="h2">Dalles d’échiquier</h2>
        <p className="hint">Capturer sur ta dalle te rapporte sa prime. Capturer sur la dalle adverse la détruit et te rapporte le montant du malus de son propriétaire.</p>
      </div>
    </div>
    <div className="tile-filters">
      <div className="seg two" role="group" aria-label="Teinte des dalles">
        {TILE_TONES.map(next => <button type="button" key={next} className={tone === next ? 'on' : ''}
          aria-pressed={tone === next} onClick={() => setTone(next)}>{TILE_TONE_NAMES[next]}</button>)}
      </div>
      <div className="seg" role="group" aria-label="Finition des dalles">
        {tileFinishes.map(next => <button type="button" key={next} className={finish === next ? 'on' : ''}
          aria-pressed={finish === next} onClick={() => setFinish(next)}>{TILE_FINISHES[next].name}</button>)}
      </div>
    </div>
    <div className="tile-catalog">{tileMaterials.map(material => {
      const tile = TILE_CATALOG[`${material}-${finish}-${tone}`]
      return <button type="button" className="card tile-card" key={tile.id} onClick={() => { clearError(); select(tile.id) }}>
        <TileSwatch id={tile.id} />
        <div className="tile-card-name"><strong>{tile.name}</strong><span>{TILE_MATERIALS[material].name}</span></div>
        <div className="tile-card-price"><Price>{formatCoins(tile.price)}</Price>{!!stock[tile.id] && <span className="muted num">× {stock[tile.id]}</span>}</div>
      </button>
    })}</div>
    {tile && <FullScreen title={tile.name} close={() => select(null)} wide>
      <div className="detail-layout">
        <div className="tile-stage"><TileSwatch id={tile.id} /></div>
        <div className="detail-copy">
          <p className="detail-meta">{TILE_TONE_NAMES[tile.tone]} · {TILE_FINISHES[tile.finish].name}<span>{stock[tile.id] ?? 0} en stock</span></p>
          <dl className="offer-facts">
            <div><dt>Prime sur ta dalle</dt><dd><Price>+{formatCoins(tile.bonus)}</Price></dd></div>
            <div><dt>Malus à la destruction</dt><dd><Price className="neg">−{formatCoins(tile.penalty)}</Price></dd></div>
          </dl>
          <PurchaseButton command={{ name: 'buyTile', tile: tile.id }} disabled={coinBalance < tile.price}
            note={coinBalance < tile.price && <p className="action-note">Il te manque {formatCoins(tile.price - coinBalance)} jetons.</p>}>
            Acheter <Price>{formatCoins(tile.price)}</Price>
          </PurchaseButton>
        </div>
      </div>
    </FullScreen>}
  </section>
}
