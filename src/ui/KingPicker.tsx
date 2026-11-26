import { kingPrize, VARIANTS } from '../game/config'
import { equippedKing, kingFinishes } from '../game/economy'
import { useApp } from './context'
import { FullScreen } from './FullScreen'
import { PieceArt, Price } from './primitives'

export function KingPicker({ close }: { close: () => void }) {
  const { save, busy, run, go, pieceLabels } = useApp()
  const current = equippedKing(save)?.id ?? null
  const finishes = kingFinishes(save)

  async function choose(id: number | null) {
    if ((await run({ name: 'equipKing', id })).changed) close()
  }

  return <FullScreen title="Finition du roi" close={close}>
    {finishes.length > 0 && <p className="detail-meta">Victoire · prime et série prolongée. Nulle · série remise à zéro. Défaite ou abandon · finition perdue.</p>}
    <button className={`opt${current === null ? ' on' : ''}`} type="button" aria-pressed={current === null}
      disabled={busy} onClick={() => void choose(null)}>
      <PieceArt type="k" size="m" /><span className="grow">Roi standard</span>
    </button>
    {finishes.map(piece => {
      const streak = piece.kingStreak ?? 0
      return <button className={`opt${piece.id === current ? ' on' : ''}`} type="button" key={piece.id}
        aria-pressed={piece.id === current} disabled={busy} onClick={() => void choose(piece.id)}>
        <PieceArt type="k" variant={piece.variant} size="m" />
        <span className="grow"><span className="t">{VARIANTS[piece.variant].name}</span>
          <span className="s block">{streak} {streak === 1 ? 'victoire' : 'victoires'} de suite{pieceLabels.has(piece.id) && ` · ${pieceLabels.get(piece.id)}`}</span></span>
        <Price>+{kingPrize(piece.variant, streak)}</Price>
      </button>
    })}
    {!finishes.length && <><p className="empty">Aucune finition de roi en réserve.</p>
      <div className="acts"><button className="btn line block" type="button" onClick={() => go('shop', 'marchand')}>Marchand itinérant</button>
        <button className="btn line block" type="button" onClick={() => go('shop', 'marketplace')}>Marketplace</button></div></>}
  </FullScreen>
}
