import { useState } from 'react'
import { BOARD_THEMES, type BoardTheme } from '../game/boardThemes'
import { BoardThemePreview } from '../ui/BoardThemePreview'
import { useApp } from '../ui/context'
import { FullScreen } from '../ui/FullScreen'
import { formatCoins, Price } from '../ui/primitives'
import { PurchaseButton } from '../ui/PurchaseButton'

const themeIds = Object.keys(BOARD_THEMES) as BoardTheme[]

export function BoardThemes() {
  const { save, coinBalance, run, busy, clearError } = useApp()
  const [selected, select] = useState<{ id: BoardTheme; purchase: boolean } | null>(null)
  const { owned, equipped } = save.boardCollection
  const theme = selected && BOARD_THEMES[selected.id]
  const isOwned = selected !== null && owned.includes(selected.id)
  const equippedTheme = selected?.id === equipped
  const close = () => select(null)

  return <section aria-label="Thèmes d’échiquier">
    <div className="tile-shop-heading"><div><h2 className="h2">Skins d’échiquier</h2>
      <p className="hint">Change l’apparence des quatre rangées de ton côté.</p></div></div>
    <div className="vitrine board-theme-catalog">
      {themeIds.map(id => <button type="button" className="card offer board-theme-card" key={id}
        onClick={() => { clearError(); select({ id, purchase: !owned.includes(id) }) }}>
        <BoardThemePreview theme={id} />
        <div className="n">{BOARD_THEMES[id].name}</div>
        {equipped === id ? <span className="rar">Équipé</span> : owned.includes(id) ? <span className="rar">Possédé</span> : <Price>{formatCoins(BOARD_THEMES[id].price)}</Price>}
      </button>)}
    </div>
    {selected && theme && <FullScreen title={theme.name} close={close} wide>
      <div className="detail-layout">
        <div className="board-theme-detail"><BoardThemePreview theme={selected.id} pieces /></div>
        <div className="detail-copy">
          <p className="detail-meta">{theme.description}</p>
          {selected.purchase ?
            <PurchaseButton command={{ name: 'buyTheme', theme: selected.id }} disabled={isOwned || coinBalance < theme.price} onConfirmed={close}
              note={isOwned ? <p className="action-note">{equippedTheme ? 'Skin équipé' : 'Skin possédé'}</p> :
                coinBalance < theme.price && <p className="action-note">Il te manque {formatCoins(theme.price - coinBalance)} jetons.</p>}>
              Acheter et équiper <Price>{formatCoins(theme.price)}</Price>
            </PurchaseButton>
            : equippedTheme ? <p className="action-note">Skin équipé</p> :
            <button type="button" className="btn ink block" disabled={busy} onClick={async () => {
              if ((await run({ name: 'equipTheme', theme: selected.id })).changed) close()
            }}>
              Équiper
            </button>}
        </div>
      </div>
    </FullScreen>}
  </section>
}
