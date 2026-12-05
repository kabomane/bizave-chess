import { useState } from 'react'
import type { PieceType } from '../chess/engine'
import { abandonmentStreak, SUSPENSION_MESSAGE } from '../game/abandonment'
import { ACTIVE_MIN_ELO } from '../game/clandestineActive'
import { BACK_RANK, collectionRate, CONFIG, cost, eloAfter, FILES, isCollection, kingPrize, matchBot, NAMES, plasticPercent, SLOTS, VARIANTS } from '../game/config'
import { equippedKing, inventoryValue, reserve } from '../game/economy'
import { validLineup } from '../game/match'
import type { Preset } from '../game/model'
import { randomId } from '../storage/database'
import { tileSurface } from '../ui/BoardTile'
import { Header, useApp } from '../ui/context'
import { FullScreen } from '../ui/FullScreen'
import { KingPicker } from '../ui/KingPicker'
import { formatSuspension, useMatchSuspension } from '../ui/matchSuspension'
import { Icon, malusText, percent, PieceArt, Price, signed } from '../ui/primitives'
import { ActiveRegistration } from './Clandestine'
import { TileEditor } from './TileEditor'
import { TimerEquipment } from './TimerShop'

export function Play() {
  const { save, go } = useApp()
  const suspension = useMatchSuspension(save.suspendedUntil)
  const bot = matchBot(save.elo)
  const showClandestine = save.elo >= ACTIVE_MIN_ELO
  const soloLocked = !!save.clandestineEntry
  const placing = CONFIG.placement - save.stats.games
  const eloCeiling = 2000
  const eloRange = eloCeiling - CONFIG.eloFloor
  const eloPosition = 100 * Math.max(0, Math.min(eloRange, save.elo - CONFIG.eloFloor)) / eloRange
  const outcomes = [
    { label: 'Victoire', result: 'win', reward: bot.reward },
    { label: 'Nulle', result: 'draw' },
    { label: 'Défaite', result: 'loss' },
    { label: 'Abandon', result: 'loss', reward: -bot.reward * abandonmentStreak(save.history).multiplier },
  ] as const

  return <div className="play-menu" data-clandestine={showClandestine || undefined}>
    <Header><h1 className="title">Jouer</h1></Header>
    <div className="play-modes">
      <section className="card play-elo" aria-labelledby="play-elo-title">
        <h2 className="kicker" id="play-elo-title">Ton Elo</h2>
        <strong className="num play-elo-score">{save.elo.toLocaleString('fr-FR')}</strong>
        <div className="play-elo-scale" aria-hidden="true">
          <div className="play-elo-track"><span style={{ left: `${eloPosition}%` }} /></div>
          <div className="num play-elo-ticks">
            {[CONFIG.eloFloor, CONFIG.eloFloor + eloRange / 2, eloCeiling].map(tick =>
              <span key={tick}>{tick.toLocaleString('fr-FR')}</span>)}
          </div>
        </div>
      </section>
      <section className="card play-mode" aria-labelledby="play-solo">
        <div className="play-mode-heading">
          <div>
            <h2 className="h2" id="play-solo">Solo</h2>
            <p>Contre {bot.name} · <span className="num">{bot.elo} Elo</span></p>
          </div>
          <span className="play-mode-icon"><Icon name="play" /></span>
        </div>
        <button className="btn ink block" type="button" disabled={soloLocked || suspension > 0}
          data-suspended={suspension > 0 || undefined} onClick={() => go('prep')}>
          Préparer l’armée{suspension > 0 && <span className="num">{formatSuspension(suspension)}</span>}
        </button>
        {suspension > 0 ? <p className="play-mode-status">{SUSPENSION_MESSAGE}</p>
          : soloLocked && <p className="play-mode-status">Solo indisponible pendant ta réservation.</p>}
      </section>
      {showClandestine && <ActiveRegistration suspension={suspension} />}
      <details className="card play-details">
        <summary>Gains et Elo en solo <Icon name="chev" /></summary>
        <div className="play-details-body">
          {outcomes.map(outcome => {
            const rating = eloAfter(save.elo, bot, outcome.result, save.stats.games) - save.elo
            return <div className="row" key={outcome.label}>
              <span className="grow">{outcome.label}</span>
              <span className={`num ${rating < 0 ? 'neg' : 'muted'}`}>{signed(rating)} Elo</span>
              <span className="play-reward">
                {'reward' in outcome ? <Price className={outcome.reward < 0 ? 'neg' : ''}>{signed(outcome.reward)}</Price>
                  : <span aria-label="Aucune prime" className="muted">—</span>}
              </span>
            </div>
          })}
          <p>Les primes de capture s’ajoutent à chaque résultat.</p>
          {placing > 0 && <p>Variations d’Elo doublées pendant les {placing} parties de placement restantes.</p>}
        </div>
      </details>
    </div>
  </div>
}

const presets: [Preset, string, string][] = [
  ['full', 'Armée complète', 'Coût minimal'],
  ['safe', 'Sans collection', 'Bois et plastique'],
  ['valuable', 'Valeur maximale', 'Pièces les plus chères'],
]

export function Prep({ clandestineBack }: { clandestineBack?: () => void } = {}) {
  const { save, busy, run, go, clearError } = useApp()
  const suspension = useMatchSuspension(clandestineBack ? undefined : save.suspendedUntil)
  const [matchId] = useState(randomId)
  const [selected, select] = useState<string | null>(null)
  const [editingTiles, editTiles] = useState(false)
  const [editingKing, editKing] = useState(false)
  const king = equippedKing(save)
  const lineup = validLineup(save)
  const bot = matchBot(save.elo)
  const byId = new Map(save.pieces.map(piece => [piece.id, piece]))
  const deployed = Object.values(lineup).flatMap(id => {
    const piece = byId.get(id ?? -1)
    return piece ? [piece] : []
  })
  const rare = deployed.filter(piece => isCollection(piece.variant))
  const plastic = deployed.filter(piece => piece.variant === 'plastique').length
  const bonus = rare.reduce((sum, piece) => sum + collectionRate(piece.type, piece.variant), 0)
  const slot = SLOTS.find(([square]) => selected === square)

  return <>
    <Header back={clandestineBack ?? "play"}>
      <div className="kicker">{clandestineBack ? 'Clandestine active' : <>contre {bot.name} · {bot.elo} Elo</>}</div>
      <h1 className="title mt-1">Composition</h1>
    </Header>
    <div className="desktop-split prep-layout">
      <figure className="plate">
        <div className="diagram" aria-label="Position de départ">
          {Array.from({ length: 64 }, (_, index) => {
            const rank = 8 - Math.floor(index / 8)
            const file = index % 8
            const square = FILES[file] + rank
            const style = 'c' + ((file + rank) % 2 === 1 ? ' d' : '')
            const coord = <>{file === 0 && <span className="cr">{rank}</span>}{rank === 1 && <span className="cf">{FILES[file]}</span>}</>
            if (rank >= 7) return <div className={style + ' foe'} key={square}>{coord}<PieceArt type={(rank === 7 ? 'p' : BACK_RANK[file]) as PieceType} color="b" /></div>
            const theme = rank <= 4 ? save.boardCollection.equipped : undefined
            const tile = tileSurface(save.boardTiles.equipped[(rank - 1) * 8 + file])
            if (rank >= 3) return <div className={style} key={square} data-board-theme={theme} {...tile}>{coord}</div>
            const type = (rank === 2 ? 'p' : BACK_RANK[file]) as PieceType
            if (type === 'k') return <button type="button" className={style} key={square} data-board-theme={theme} {...tile}
              aria-label="Finition du roi" onClick={() => { clearError(); editKing(true) }}>{coord}<PieceArt type="k" variant={king?.variant} /></button>
            const piece = byId.get(lineup[square] ?? -1)
            return <button className={style + (piece ? '' : ' empty')} key={square} data-board-theme={theme} {...tile}
              aria-label={NAMES[type] + ' en ' + square + (piece ? ' · ' + VARIANTS[piece.variant].name : ', case vide')}
              onClick={() => { clearError(); select(square) }}>{coord}<PieceArt type={type} variant={piece?.variant} /></button>
          })}
        </div>
        <figcaption>Sélectionne une pièce pour changer d’exemplaire.</figcaption>
      </figure>
      <div className="prep-controls">
        <button type="button" className="btn line block prep-tiles" onClick={() => { clearError(); editTiles(true) }}>
          Placer les dalles <span className="num muted">{Object.keys(save.boardTiles.equipped).length} / 32</span>
        </button>
        {!clandestineBack && <TimerEquipment />}
        <div className="prep-sum">
          <div><div className="kicker">Engagées</div><b className="num">{deployed.length}<small> / 15</small></b></div>
          <div><div className="kicker">Valeur exposée</div><b className={deployed.length || king ? 'num risk' : 'num'}>{inventoryValue(deployed) + (king ? cost('k', king.variant) : 0)}</b></div>
        </div>
        <section className="prep-presets" aria-labelledby="prep-presets-title">
          <h2 className="kicker" id="prep-presets-title">Composition rapide</h2>
          <div className="presets">
            {presets.map(([preset, label, detail]) => <button className="card" type="button" key={preset} disabled={busy}
              onClick={() => void run({ name: 'preset', preset })}>
              <strong>{label}</strong><span>{detail}</span>
            </button>)}
          </div>
        </section>
        {king && <div className="engaged-rare"><PieceArt type="k" variant={king.variant} />
          <span>Roi {VARIANTS[king.variant].material} · <Price>+{kingPrize(king.variant, king.kingStreak ?? 0)}</Price> à la victoire<br />Finition perdue en cas de défaite ou d’abandon.</span>
        </div>}
        {rare.length > 0 && <div className="engaged-rare">
          <span className="flex flex-wrap">{rare.map(piece => <PieceArt key={piece.id} type={piece.type} variant={piece.variant} />)}</span>
          <span>{rare.length} {rare.length === 1 ? 'pièce' : 'pièces'} de collection · gains <b className="summary-value">{percent(bonus)}</b></span>
        </div>}
        {plastic > 0 && <div className="engaged-rare"><PieceArt type="p" variant="plastique" /><span>{plastic} {plastic === 1 ? 'pièce' : 'pièces'} en plastique · gains <b className="neg">{malusText(plasticPercent(plastic))}</b></span></div>}
        <p className="hint">Ta couleur est tirée au sort au lancement. Toute pièce capturée est perdue définitivement.</p>
        <div className="prep-dock-space h-24" />
        <div className="dock"><div className="in">
          <button className="btn ink block" disabled={busy || !!save.clandestineEntry || suspension > 0} data-suspended={suspension > 0 || undefined}
            onClick={clandestineBack ?? (() => void run({ name: 'start', id: matchId }))}>
            {clandestineBack ? 'Valider la composition' : save.clandestineEntry ? 'Solo verrouillé' : 'Commencer la partie'}
            {suspension > 0 && <span className="num">{formatSuspension(suspension)}</span>}
          </button>
        </div></div>
      </div>
    </div>
    {slot && slot[1] !== 'k' && <SlotView square={slot[0]} type={slot[1]} close={() => select(null)} shop={() => go('shop', 'atelier')} />}
    {editingTiles && <TileEditor close={() => editTiles(false)} />}
    {editingKing && <KingPicker close={() => editKing(false)} />}
  </>
}

function SlotView({ square, type, close, shop }: {
  square: string; type: Exclude<PieceType, 'k'>; close: () => void; shop: () => void
}) {
  const { save, run, busy, pieceLabels } = useApp()
  const lineup = validLineup(save)
  const current = lineup[square]
  const used = new Set(Object.entries(lineup).filter(([key]) => key !== square).map(([, id]) => id))
  const available = reserve(save, type).filter(piece => !used.has(piece.id)).sort((a, b) => cost(b.type, b.variant) - cost(a.type, a.variant) || a.id - b.id)

  async function choose(id: number | null) {
    const result = await run({ name: 'slot', square, id })
    if (result.changed) close()
  }

  return <FullScreen title={NAMES[type] + ' · ' + square} close={close}>
    <p className="detail-meta">Choisis l’exemplaire à engager.</p>
    {available.length ? available.map(piece => <button className={`opt ${piece.id === current ? 'on' : ''}`} key={piece.id} disabled={busy} onClick={() => void choose(piece.id)}>
      <PieceArt type={type} variant={piece.variant} size="m" />
      <div className="grow"><div className="t">{VARIANTS[piece.variant].name}</div><div className="s">{[pieceLabels.get(piece.id), piece.origin].filter(Boolean).join(' · ')}</div>
        {isCollection(piece.variant) && <div className="s">{percent(collectionRate(type, piece.variant))} si la pièce survit</div>}
      </div>
      <Price>{cost(type, piece.variant)}</Price>
    </button>) : <p className="empty">Aucun exemplaire disponible.</p>}
    <div className="acts">
      {current != null && <button className="btn line block" disabled={busy} onClick={() => void choose(null)}>Laisser la case vide</button>}
      {!available.length && <button className="btn ink block" onClick={shop}>Aller à la boutique</button>}
    </div>
  </FullScreen>
}
