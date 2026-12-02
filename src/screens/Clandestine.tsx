import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { Color, PieceType } from '../chess/engine'
import engine from '../chess/engine'
import { TIER_NAMES, type MarketTotals, type PublicClandestineMatch } from '../game/clandestine'
import { activeBlock, activeOpponent } from '../game/clandestineActive'
import { equippedKing } from '../game/economy'
import { validLineup } from '../game/match'
import { FILES, NAMES, VARIANTS } from '../game/config'
import { randomId, readActiveCooldown, readClandestine, readClandestineFrame } from '../storage/database'
import { useApp } from '../ui/context'
import { pieceMotion } from '../ui/Board'
import { tileLabel, tileSurface } from '../ui/BoardTile'
import { formatCoins, Icon, PieceArt, Price, Section } from '../ui/primitives'

export const PREPARE_ACTIVE = 'prepare-active'
const sides = ['w', 'b'] as const
const colours = { w: 'Blancs', b: 'Noirs' }
const phaseOrder = { open: 0, locked: 1, live: 2, settled: 3 } as const

function countdown(ms: number) {
  const seconds = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

function signedCoins(value: bigint) {
  return `${value > 0n ? '+' : value < 0n ? '−' : ''}${formatCoins(value < 0n ? -value : value)}`
}

function displayPhase(match: PublicClandestineMatch, now: number) {
  if (match.phase === 'settled' || now < (match.liveUntil ?? match.startAt)) return match.phase
  return 'syncing'
}

function useClandestineClock(active: boolean) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!active) return
    function tick() { setNow(previous => Math.max(previous, Date.now())) }
    function restore(event: PageTransitionEvent) { if (event.persisted) tick() }
    tick()
    const timer = window.setInterval(tick, 1000)
    document.addEventListener('visibilitychange', tick)
    window.addEventListener('pageshow', restore)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
      window.removeEventListener('pageshow', restore)
    }
  }, [active])
  return now
}

export function Clandestine() {
  const matches = useLiveQuery(readClandestine, [])
  const cooldown = useLiveQuery(readActiveCooldown, [])
  const { openClandestine, save } = useApp()
  const now = useClandestineClock(!!matches?.some(match => match.phase !== 'settled') || !!cooldown)
  const ordered = (matches ?? []).filter(match => displayPhase(match, now) !== 'syncing')
    .sort((a, b) => phaseOrder[a.phase] - phaseOrder[b.phase] || a.startAt - b.startAt)
  const active = matches?.find(match => match.id === save.clandestineEntry)
  const protectedPassive = !!matches?.some(match => !match.fighter && match.phase !== 'settled')
  const block = activeBlock(save, now, cooldown ?? 0, protectedPassive)
  const title = 'Parties clandestines'

  return <section aria-label={title}>
    <Section title={title} />
    <div className="card clandestine-card">
      <div className="clandestine-entry clandestine-active-entry">
        {active ? <button className="btn ink block" type="button" onClick={() => openClandestine(active.id)}>
          Votre rencontre · <span className="num">{countdown(active.startAt - now)}</span>
        </button> : <button className="btn ink block" type="button" disabled={!matches || cooldown === undefined || !!block}
          onClick={() => openClandestine(PREPARE_ACTIVE)}>
          {block === 'Le délai réglementaire est en cours.' ? <>Disponible dans <span className="num">{countdown((cooldown ?? 0) - now)}</span></>
            : 'Participer à une clandestine'}
        </button>}
        {!active && block && block !== 'Le délai réglementaire est en cours.' && <p className="hint">{block}</p>}
      </div>
      {ordered.filter(match => match.id !== active?.id).map(match => <MatchCard key={match.id} match={match} now={now} open={() => openClandestine(match.id)} />)}
    </div>
  </section>
}

function MatchCard({ match, now, open }: { match: PublicClandestineMatch; now: number; open: () => void }) {
  const { phase } = match
  const upcoming = phase === 'open' || phase === 'locked'
  return <div className="clandestine-entry">
    <button type="button" className="row clandestine-row" data-phase={phase} onClick={open}>
      <span className="res"><span><span className="sr-only">Palier </span>{TIER_NAMES[match.tier]}</span></span>
      <span className="grow">
        <span className="clandestine-label font-medium">{match.fighter && (phase === 'settled' ? 'Clandestine active · ' : 'Votre rencontre · ')}{upcoming ? <>Départ dans <b className="num">{countdown(match.startAt - now)}</b></>
          : phase === 'live' ? 'En direct' : 'Voir le bilan'}</span>
        <span className="s">Total des mises · <span className="num font-semibold">{formatCoins(match.totals.w + match.totals.b)}</span><span className="sr-only"> jetons</span></span>
      </span>
      <Icon name="chev" className="ico chev" />
    </button>
    {phase === 'live' && !match.fighter && <LiveBoard id={match.id} finished={false} inline />}
  </div>
}

export function ClandestinePage({ id }: { id: string }) {
  const matches = useLiveQuery(readClandestine, [])
  const match = matches?.find(item => item.id === id)
  const now = useClandestineClock(!!match && match.phase !== 'settled')
  const heading = useRef<HTMLHeadingElement>(null)
  const { go } = useApp()
  const back = () => go('home')
  useLayoutEffect(() => { heading.current?.focus({ preventScroll: true }) }, [])

  return <div className="clandestine-page">
    <header className="top clandestine-page-header">
      <button className="icon-btn" type="button" onClick={back} aria-label="Retour à l’accueil"><Icon name="back" /></button>
      <h1 className="title" ref={heading} tabIndex={-1}>{id === PREPARE_ACTIVE || match?.fighter ? 'Clandestine active' : 'Partie clandestine'}</h1>
    </header>
    {id === PREPARE_ACTIVE ? <ActivePreparation /> : match?.fighter ? <ActiveLobby key={id} match={match} now={now} close={back} />
      : match ? <Meeting key={id} match={match} now={now} close={back} />
      : <p className="empty" role="status">{matches ? 'Cette rencontre est terminée.' : 'Chargement de la rencontre…'}</p>}
  </div>
}

function ActivePreparation() {
  const { save, busy, run, go, openClandestine } = useApp()
  const [id] = useState(randomId)
  const [minutes, setMinutes] = useState(10)
  const { tier, bot } = activeOpponent(save.elo)
  const lineup = validLineup(save)
  const ids = new Set(Object.values(lineup))
  const army = save.pieces.filter(piece => ids.has(piece.id))
  const king = equippedKing(save)

  return <div className="clandestine-panel">
    <div className="clandestine-details">
      <header className="clandestine-match-header">
        <div><p className="kicker">Palier {TIER_NAMES[tier]}</p><p className="clandestine-phase">Contre {bot.name} · {bot.elo} Elo</p></div>
        <div className="clandestine-start"><span className="kicker">Sablier</span><strong>5:00</strong></div>
      </header>
      <div className="card clandestine-market">
        <div className="clandestine-pool"><span>Armée engagée</span><strong className="num">{army.length}/15</strong></div>
        <div className="clandestine-army">
          {army.map(piece => <PieceArt key={piece.id} type={piece.type} variant={piece.variant} />)}
          <PieceArt type="k" variant={king?.variant} />
        </div>
        <p className="hint">{king ? 'Finition du roi incluse.' : 'Roi standard, sans finition.'}</p>
        <button className="btn line block" type="button" onClick={() => go('clandestineArmy')}>Modifier ma composition</button>
      </div>
      <form className="card clandestine-market" onSubmit={async event => {
        event.preventDefault()
        if ((await run({ name: 'clandestineActiveRegister', id, minutes })).changed) openClandestine(id)
      }}>
        <label className="clandestine-pool" htmlFor="active-departure"><span>Départ dans</span><strong className="num">{minutes} min</strong></label>
        <input id="active-departure" className="clandestine-range" type="range" min={10} max={25} value={minutes}
          onChange={event => setMinutes(Number(event.target.value))} />
        <p className="hint">Confirme ta présence avant les deux dernières minutes. Les pièces capturées sont perdues.
          En cas de victoire, tu remportes les frais des mises. Un abandon en jeu coûte la moitié de ces frais.</p>
        <button className="btn ink block" type="submit" disabled={busy || army.length !== 15}>Réserver ma rencontre</button>
      </form>
    </div>
  </div>
}

function ActiveLobby({ match, now, close }: { match: PublicClandestineMatch; now: number; close: () => void }) {
  const { run, busy, showReceipt } = useApp()
  const fighter = match.fighter!
  const { bot } = activeOpponent(fighter.elo)
  const present = fighter.checkInAt !== undefined
  const canJoin = match.phase === 'open' && now < match.betCloseAt
  const settled = match.phase === 'settled'

  return <div className="clandestine-panel">
    <div className="clandestine-details">
      <header className="clandestine-match-header">
        <div><p className="kicker">Palier {TIER_NAMES[match.tier]} · Tu joues les {colours[fighter.side]}</p>
          <p className="clandestine-phase">{settled ? match.result?.reason : canJoin ? 'Mises ouvertes' : 'Mises closes'}</p></div>
        {!settled && <div className="clandestine-start"><span className="kicker">Départ dans</span>
          <strong>{countdown(match.startAt - now)}</strong></div>}
      </header>
      <BettingPool totals={match.totals} final={!canJoin} selected={fighter.side} />
      <div className="card clandestine-market">
        <div className="clandestine-pool"><span>{canJoin ? 'Frais estimés' : 'Frais définitifs'}</span><Price>{formatCoins(match.fees ?? 0)}</Price></div>
        <p className="hint">{match.bettors ?? 0} parieurs simulés · Contre {bot.name} ({bot.elo} Elo)</p>
        {!settled && <p className="hint">15 pièces réservées, plus le roi · Sablier de 5 min par camp. Tu ne peux pas miser sur cette rencontre.</p>}
        {present && !settled && <p className="hint" role="status">Présence confirmée. L’échiquier s’ouvrira au départ.</p>}
        {!present && canJoin && <button className="btn ink block" disabled={busy} type="button"
          onClick={() => void run({ name: 'clandestineActiveCheckIn', id: match.id })}>
          Confirmer ma présence · <span className="num">{countdown(match.betCloseAt - now)}</span></button>}
        {!present && !canJoin && !settled && <p className="hint" role="status">La confirmation de présence est fermée.</p>}
        {settled && <div className="acts">
          <button type="button" className="btn ink block" onClick={() => showReceipt(match.id)}>Voir le bilan</button>
          <button type="button" className="btn line block" disabled={busy} onClick={async () => {
            if ((await run({ name: 'clandestineAcknowledge', id: match.id })).changed) close()
          }}>Masquer ce bilan</button>
        </div>}
      </div>
    </div>
  </div>
}

function Meeting({ match, now, close }: { match: PublicClandestineMatch; now: number; close: () => void }) {
  const { save, busy, run } = useApp()
  const [side, setSide] = useState<Color>()
  const [amount, setAmount] = useState('')
  const { id } = match
  const phase = displayPhase(match, now)
  const balance = save.coins
  const stake = /^[0-9]+$/.test(amount) ? Number(amount) : 0
  const canBet = phase === 'open' && now < match.betCloseAt
  const chosenSide = match.player?.side ?? side
  const upcoming = phase === 'open' || phase === 'locked'
  const showWallet = canBet || (phase !== 'settled' && !!match.player)
  const showBoard = phase === 'live' || (phase === 'settled' && match.result?.outcome !== 'void')

  return <div className="clandestine-panel" data-board={showBoard || undefined}>
    <div className="clandestine-details">
      <header className="clandestine-match-header">
        <div>
          <p className="kicker">Palier {TIER_NAMES[match.tier]}</p>
          <p className="clandestine-phase">{canBet ? <>Mises ouvertes <span className="timer">{countdown(match.betCloseAt - now)}</span></>
            : upcoming ? 'Mises closes' : phase === 'live' ? 'En direct' : phase === 'syncing' ? 'Synchronisation du direct…' : 'Partie terminée'}</p>
        </div>
        {upcoming && <div className="clandestine-start">
          <span className="kicker">Départ dans</span>
          <strong>{countdown(match.startAt - now)}</strong>
        </div>}
      </header>
      <BettingPool totals={match.totals} final={!canBet} selected={chosenSide} choose={canBet && !match.player ? setSide : undefined} />
      {showWallet && <div className="card clandestine-wallet">
        {match.player && <div className="clandestine-wallet-line" role="status">
          <span>Ta mise <span className="muted">· {colours[match.player.side]}</span></span>
          <Price>{formatCoins(match.player.stake)}</Price>
        </div>}
        {canBet && <div className="clandestine-wallet-line muted">
          <span>Solde disponible</span>
          <Price>{formatCoins(Math.max(0, balance))}</Price>
        </div>}
        {canBet && balance > 0 && <form className="clandestine-form" onSubmit={async event => {
          event.preventDefault()
          if (!chosenSide || !Number.isSafeInteger(stake) || stake <= 0 || stake > balance || busy) return
          const request = Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-')
          if ((await run({ name: 'clandestineBet', id, side: chosenSide, stake, request })).changed) setAmount('')
        }}>
          <label className="sr-only" htmlFor="clandestine-stake">{match.player ? 'Jetons à ajouter' : 'Ta mise en jetons'}</label>
          <input id="clandestine-stake" type="text" inputMode="numeric" pattern="[0-9]+" autoComplete="off" value={amount}
            placeholder="Jetons" onChange={event => setAmount(event.target.value)} required
            aria-invalid={stake > balance || undefined} aria-describedby={stake > balance ? 'clandestine-shortfall' : undefined} />
          <button className="btn ink" type="submit" disabled={busy || !chosenSide || !Number.isSafeInteger(stake) || stake <= 0 || stake > balance}>
            {match.player ? 'Ajouter' : 'Miser'}
          </button>
          {stake > balance && <p className="clandestine-shortfall neg" id="clandestine-shortfall">Solde insuffisant.</p>}
        </form>}
      </div>}
    </div>
    {showBoard && <LiveBoard id={id} finished={phase === 'settled'} />}
    {phase === 'settled' && <ClandestineResult match={match} close={close} />}
  </div>
}

function BettingPool({ totals, final, selected, choose }: {
  totals: MarketTotals; final: boolean; selected?: Color; choose?: (side: Color) => void
}) {
  const total = totals.w + totals.b
  const whiteShare = total ? Number(totals.w * 1000n / total) / 10 : 50
  return <div className="card clandestine-market">
    <div className="clandestine-pool"><span>{final ? 'Cagnotte finale' : 'Cagnotte'}</span><Price>{formatCoins(total)}</Price></div>
    <div className="clandestine-split" aria-hidden="true"><span style={{ width: `${whiteShare}%` }} /></div>
    <div className="clandestine-fighters" role={choose ? 'group' : undefined} aria-label={choose ? 'Choisis un camp' : undefined}>
      {sides.map(color => {
        const contents = <>
          <span className="clandestine-side-art"><PieceArt type="k" color={color} /></span>
          <span className="clandestine-side-copy"><strong>{colours[color]}</strong><Price>{formatCoins(totals[color])}</Price></span>
        </>
        const active = selected === color
        return choose ? <button type="button" className="clandestine-fighter" key={color}
          onClick={() => choose(color)} aria-pressed={active} data-selected={active || undefined}>{contents}</button>
          : <div className="clandestine-fighter" data-selected={active || undefined} key={color}>{contents}</div>
      })}
    </div>
  </div>
}

function ClandestineResult({ match, close }: { match: PublicClandestineMatch; close: () => void }) {
  const { run, busy } = useApp()
  const { recap, result } = match
  if (!result) return null
  const { outcome, reason } = result
  const title = outcome === 'void' ? 'Rencontre annulée' : outcome === 'draw' ? 'Match nul' : `Les ${colours[outcome]} l’emportent`
  return <section className="card clandestine-result">
    <h3 className="h2">{title}</h3><p className="muted">{reason}</p>
    {recap && <>
      {recap.refunded && <p className="hint">Ta mise a été remboursée intégralement.</p>}
      <dl>
        <div><dt>Mise totale sur les {colours[recap.side]}</dt><dd><Price>{formatCoins(recap.stake)}</Price></dd></div>
        <div><dt>Redistribution brute</dt><dd><Price>{formatCoins(recap.gross)}</Price></dd></div>
        <div><dt>Frais clandestins</dt><dd><Price>{signedCoins(-recap.fee)}</Price></dd></div>
        <div><dt>Variation du solde au règlement</dt><dd><Price>{signedCoins(recap.delta)}</Price></dd></div>
        <div className="clandestine-net"><dt>Bilan net</dt><dd className={recap.net < 0n ? 'neg' : undefined}><Price>{signedCoins(recap.net)}</Price></dd></div>
      </dl>
    </>}
    <button className="btn ink block" type="button" disabled={busy} onClick={async () => {
      if ((await run({ name: 'clandestineAcknowledge', id: match.id })).changed) close()
    }}>Compris</button>
  </section>
}

type LiveFrame = NonNullable<Awaited<ReturnType<typeof readClandestineFrame>>>

function LiveBoard({ id, finished, inline = false }: {
  id: string; finished: boolean; inline?: boolean
}) {
  const { run } = useApp()
  const root = useRef<HTMLDivElement>(null)
  const playback = useRef({ ply: -1, continuous: false })
  const watched = useRef(false)
  const [visible, setVisible] = useState(!inline)
  const [display, setDisplay] = useState<{ frame: LiveFrame; animate: boolean }>()
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!inline || !root.current) return
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting))
    observer.observe(root.current)
    return () => observer.disconnect()
  }, [inline])

  const hasFrame = !!display
  useEffect(() => {
    if (inline || !hasFrame || finished || watched.current || document.hidden) return
    watched.current = true
    void run({ name: 'clandestineWatch', id })
  }, [inline, hasFrame, finished, id, run])

  useEffect(() => {
    const cursor = playback.current
    if (!visible) {
      cursor.continuous = false
      return
    }
    let mounted = true
    let inFlight = false
    let revision = 0
    async function tick() {
      if (inFlight || document.hidden) return
      inFlight = true
      const requestRevision = revision
      try {
        const next = await readClandestineFrame(id, cursor.ply)
        if (!mounted || document.hidden || requestRevision !== revision) return
        if (next) {
          setDisplay({ frame: next, animate: cursor.continuous && cursor.ply >= 0 && next.ply === cursor.ply + 1 })
          cursor.ply = next.ply
          cursor.continuous = true
        }
        setFailed(false)
      } catch {
        if (mounted && !document.hidden && requestRevision === revision) setFailed(true)
      } finally {
        inFlight = false
        if (mounted && requestRevision !== revision && !document.hidden) void tick()
      }
    }
    function resetPlayback() {
      revision++
      cursor.ply = -1
      cursor.continuous = false
      setDisplay(undefined)
      setFailed(false)
    }
    function visibilityChanged() { resetPlayback(); if (!document.hidden) void tick() }
    function restore(event: PageTransitionEvent) { if (event.persisted) visibilityChanged() }
    void tick()
    const timer = finished ? undefined : window.setInterval(tick, 250)
    document.addEventListener('visibilitychange', visibilityChanged)
    window.addEventListener('pagehide', resetPlayback)
    window.addEventListener('pageshow', restore)
    return () => {
      mounted = false
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', visibilityChanged)
      window.removeEventListener('pagehide', resetPlayback)
      window.removeEventListener('pageshow', restore)
    }
  }, [id, finished, visible])

  return <div className={'clandestine-live' + (inline ? ' clandestine-live-inline' : '')} ref={root}>
    {display ? <SpectatorPosition {...display} finished={finished} />
      : <p className="empty" role="status">{failed ? 'Échiquier momentanément indisponible.' : 'Préparation de l’échiquier…'}</p>}
  </div>
}

function SpectatorPosition({ frame, animate, finished }: { frame: LiveFrame; animate: boolean; finished: boolean }) {
  const { position, last, notation, variants, themes, tiles } = frame
  const checked = engine.inCheck(position) ? position.kings[position.turn] : -1
  return <>
    <div className="board" role="group" aria-label={finished ? 'Position finale' : 'Échiquier en direct'}>
      {Array.from({ length: 64 }, (_, index) => {
        const file = index % 8
        const rank = 7 - Math.floor(index / 8)
        const square = rank * 16 + file
        const letter = position.b[square]
        const color = letter && !engine.isW(letter) ? 'b' : 'w'
        const type = letter?.toLowerCase() as PieceType | undefined
        const variant = variants[square]
        const tile = tiles[square]
        const animation = animate && last ? pieceMotion(last, square, 'w') : undefined
        const label = [engine.sqName(square), type ? `${NAMES[type]}, ${colours[color]}` : 'case vide',
          variant && VARIANTS[variant].name, tile && `Dalle ${tileLabel(tile)}`].filter(Boolean).join(' · ')
        const classes = ['sq', (rank + file) % 2 === 0 && 'd', (last?.from === square || last?.to === square) && 'last', checked === square && 'chk'].filter(Boolean).join(' ')
        return <div className={classes} role="img" aria-label={label} data-board-theme={themes[rank < 4 ? 'w' : 'b']} {...tileSurface(tile)} key={square}>
          {file === 0 && <span className="cr" aria-hidden="true">{rank + 1}</span>}
          {rank === 0 && <span className="cf" aria-hidden="true">{FILES[file]}</span>}
          {type && <span key={animation ? frame.ply : 'rest'} className={'piece' + (animation ? ' sliding' : '')} style={animation}>
            <PieceArt type={type} color={color} variant={variant ?? undefined} />
          </span>}
        </div>
      })}
    </div>
    <p className="clandestine-turn muted">{finished ? 'Position finale' : `Trait aux ${colours[position.turn].toLowerCase()}`}{notation && ` · Dernier coup ${notation}`}</p>
  </>
}
