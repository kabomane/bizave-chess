import { ACTIVE_INCIDENT, FORFEIT_REASON } from '../game/clandestineActive'
import { VARIANTS } from '../game/config'
import type { Summary as Receipt } from '../game/model'
import { useApp } from '../ui/context'
import { formatSuspension, useMatchSuspension } from '../ui/matchSuspension'
import { malusText, percent, PieceArt, PieceStack, signed } from '../ui/primitives'
import { MoveList } from './GameView'

export function Summary({ receipt, back }: { receipt: Receipt; back: () => void }) {
  const { go, save } = useApp()
  const suspension = useMatchSuspension(receipt.kind ? undefined : save.suspendedUntil)
  if (receipt.kind === 'clandestineActive' && (receipt.why === ACTIVE_INCIDENT || receipt.why === FORFEIT_REASON)) {
    const forfeited = receipt.why === FORFEIT_REASON
    return <><div className="result">
      <p className="kicker">Clandestine active</p>
      <h1 className="stamp m-0">{forfeited ? 'Forfait' : 'Annulée'}</h1>
      <p className="sub">{forfeited ? 'Ta présence n’a pas été confirmée pendant les deux dernières minutes.' : 'Incident technique. Ta participation quotidienne est de nouveau disponible.'}</p>
      <p className="sub">Aucune pièce perdue et aucune pénalité en jetons.</p>
      {forfeited && <p className="sub">Elo : {receipt.eloBefore} → {receipt.eloAfter} ({signed(receipt.dElo)})</p>}
    </div><button className="btn line block mt-4" onClick={back}>Terminer</button></>
  }
  const title = { win: 'Victoire', loss: 'Défaite', draw: 'Nulle' }[receipt.result]
  const moves = Math.ceil(receipt.moves / 2)
  const enemy = receipt.me === 'w' ? 'b' : 'w'
  const lostValue = receipt.lost.reduce((total, piece) => total + (piece.w ?? 0), 0)
  const promotionCost = Math.max(0, receipt.replace - lostValue)
  const tiles = receipt.tiles
  const king = receipt.kingFinish
  const wonKingFinish = receipt.wonKingFinish
  const timer = receipt.timer

  return <>
    <div className="result">
      {receipt.kind && <p className="kicker">Clandestine active</p>}
      <h1 className={`stamp m-0 ${receipt.result === 'draw' ? 'ink' : ''}`}>{title}</h1>
      <div className="sub">{receipt.why} contre {receipt.bot} · {moves} {moves === 1 ? 'coup' : 'coups'}</div>
      <div className="elo-chg"><span className="num">{receipt.eloBefore}</span><span className="arr">→</span>
        <b className="num">{receipt.eloAfter}</b><em className={'num ' + (receipt.dElo < 0 ? 'neg' : '')}>{signed(receipt.dElo)}</em>
      </div>
      <div className="kicker mt-2.5">Avec les {receipt.me === 'w' ? 'Blancs' : 'Noirs'}{receipt.special && ' · armée de collection adverse'}</div>
    </div>
    <div className="desktop-split summary-layout">
      <div className="list ledger mt-[22px]">
        <Entry value={'+' + receipt.capGain}>Primes de capture <span className="muted">× {receipt.captures.length}</span></Entry>
        <Entry value={receipt.winGain ? signed(receipt.winGain) : '—'}>{receipt.kind ? 'Frais clandestins remportés' : 'Bonus de victoire'}</Entry>
        {!!king?.bonus && <Entry value={signed(king.bonus)}>Prime du roi · {king.streak} {king.streak === 1 ? 'victoire' : 'victoires'} de suite</Entry>}
        {king && receipt.result === 'draw' && <Entry value="0">Série du roi remise à zéro</Entry>}
        {receipt.coll > 0 && <Entry value={signed(receipt.collGain)}>Bonus de collection <span className="muted">{percent(receipt.coll)}</span></Entry>}
        {receipt.plastic > 0 && <Entry value={receipt.malusLoss ? signed(-receipt.malusLoss) : '—'}>Malus plastique <span className="muted">{malusText(receipt.malus * 100)}</span></Entry>}
        {!!tiles?.bonuses && <Entry value={signed(tiles.bonuses)}>Primes des dalles</Entry>}
        {!!tiles?.penalties && <Entry value={signed(-tiles.penalties)}>Malus des dalles</Entry>}
        {receipt.penalty > 0 && <Entry value={signed(-receipt.penalty)}>Pénalité d’abandon</Entry>}
        {timer && <Entry value={timer.bonus ? signed(timer.bonus) : '—'}>Bonus du chrono <span className="muted">{percent(timer.effectiveBonusPercent)}</span></Entry>}
        <Entry value={signed(receipt.total)}>Jetons versés au solde</Entry>
        <Entry value={lostValue ? signed(-lostValue) : '—'}>Valeur des pièces perdues</Entry>
        {!!king?.lostValue && <Entry value={signed(-king.lostValue)}>Finition du roi perdue</Entry>}
        {promotionCost > 0 && <Entry value={signed(-promotionCost)}>Coût des promotions</Entry>}
        {!!tiles?.lostValue && <Entry value={signed(-tiles.lostValue)}>Valeur des dalles détruites <span className="muted">× {tiles.destroyed}</span></Entry>}
        <Entry value={signed(receipt.net)} total>Bilan</Entry>
      </div>
      <div>
        <div className="list receipt-pieces mt-3">
          <div className="block3"><div className="k2"><span>Capturées</span><span className="num">{receipt.captures.length}</span></div>
            {receipt.captures.length ? <div className="pcs"><PieceStack pieces={receipt.captures} color={enemy} /></div> : <div className="receipt-empty">Aucune capture.</div>}
          </div>
          <div className="block3"><div className="k2"><span>Perdues</span><span className="num">{receipt.lost.length}</span></div>
            {receipt.lost.length ? <div className="pcs"><PieceStack pieces={receipt.lost} color={receipt.me} /></div> : <div className="receipt-empty">Aucune pièce capturée par l’Automate.</div>}
          </div>
          {receipt.gained.length > 0 && <div className="block3"><div className="k2"><span>Gagnées par promotion</span><span className="num">{receipt.gained.length}</span></div>
            <div className="pcs"><PieceStack pieces={receipt.gained} color={receipt.me} /></div>
          </div>}
          {wonKingFinish && <div className="block3">
            <div className="k2"><span>Finition du roi récupérée</span></div>
            <div className="pcs items-center"><PieceArt type="k" variant={wonKingFinish} color={receipt.me} /> {VARIANTS[wonKingFinish].name}</div>
          </div>}
          <div className="block3"><div className="k2"><span>Pièces en réserve</span><span className="num summary-value">{receipt.reserveNow}</span></div></div>
        </div>
        {receipt.notation.length > 0 && <details className="list receipt-moves mt-3"><summary>Historique des coups</summary>
          <div className="moves num"><MoveList notation={receipt.notation} /></div>
        </details>}
        <div className="mt-[22px] grid grid-cols-[1fr_1.4fr] gap-2.5">
          <button className="btn line" onClick={back}>Terminer</button>
          <button className="btn ink" disabled={suspension > 0} data-suspended={suspension > 0 || undefined}
            onClick={() => go(receipt.kind ? 'home' : 'prep')}>
            {receipt.kind ? 'Accueil' : 'Rejouer'}{suspension > 0 && <span className="num">{formatSuspension(suspension)}</span>}
          </button>
        </div>
      </div>
    </div>
  </>
}

function Entry({ value, total, children }: { value: string; total?: boolean; children: React.ReactNode }) {
  return <div className={`l ${total ? 'total' : ''}`}><span>{children}</span>
    <span className={`v num ${value.startsWith('−') ? 'neg' : ''}`}>{value}</span></div>
}
