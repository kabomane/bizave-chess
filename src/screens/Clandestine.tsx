import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState } from 'react'
import type { Color, PieceType } from '../chess/engine'
import engine from '../chess/engine'
import { clandestineBetBalance, CLANDESTINE_TEST_BALANCE, TIER_NAMES, type MarketTotals, type PublicClandestineMatch } from '../game/clandestine'
import { FILES, NAMES, VARIANTS } from '../game/config'
import { readClandestine, readClandestineFrame } from '../storage/database'
import { useApp } from '../ui/context'
import { pieceMotion } from '../ui/Board'
import { tileLabel, tileSurface } from '../ui/BoardTile'
import { FullScreen } from '../ui/FullScreen'
import { formatCoins, Icon, PieceArt, Price, Section } from '../ui/primitives'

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

function useClandestineClock(active: boolean) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!active) return
    function tick() { setNow(previous => Math.max(previous, Date.now())) }
    tick()
    const timer = window.setInterval(tick, 1000)
    document.addEventListener('visibilitychange', tick)
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', tick) }
  }, [active])
  return now
}

export function Clandestine({ initialMatchId }: { initialMatchId?: string }) {
  const matches = useLiveQuery(readClandestine, [])
  const ordered = [...matches ?? []].sort((a, b) => phaseOrder[a.phase] - phaseOrder[b.phase] || Number(!!b.test) - Number(!!a.test) || a.startAt - b.startAt)
  const [selected, select] = useState(initialMatchId)
  const { clearError } = useApp()
  const now = useClandestineClock(ordered.some(match => match.phase === 'open' || match.phase === 'locked'))
  const current = ordered.find(match => match.id === selected)
  if (!ordered.length) return null
  const title = ordered.some(match => match.phase !== 'settled') ? 'Parties clandestines'
    : ordered.length === 1 ? 'Bilan clandestin' : 'Bilans clandestins'

  return <section aria-label={title}>
    <Section title={title} />
    <div className="card clandestine-card">
      {ordered.map(match => <MatchCard key={match.id} match={match} now={now} paused={!!current}
        open={() => { clearError(); select(match.id) }} />)}
    </div>
    {current && <Meeting key={current.id} match={current} now={now} close={() => select(undefined)} />}
  </section>
}

function MatchCard({ match, now, paused, open }: { match: PublicClandestineMatch; now: number; paused: boolean; open: () => void }) {
  const { phase } = match
  const upcoming = phase === 'open' || phase === 'locked'
  const metadata = `Palier ${TIER_NAMES[match.tier]}${match.test ? ' · Test' : ''}`
  return <div className="clandestine-entry">
    <button type="button" className="row clandestine-row" data-phase={phase} onClick={open}>
      <span className="res clandestine-mark" aria-hidden="true"><PieceArt type="n" size="m" /></span>
      <span className="grow">
        <span className="clandestine-label font-medium">{upcoming ? <>Départ dans <b className="num">{countdown(match.startAt - now)}</b></>
          : phase === 'live' ? 'En direct' : 'Voir le bilan'}</span>
        <span className="s">{metadata}</span>
      </span>
      <Icon name="chev" className="ico chev" />
    </button>
    {phase === 'live' && <LiveBoard id={match.id} finished={false} inline paused={paused} />}
  </div>
}

function Meeting({ match, now, close }: { match: PublicClandestineMatch; now: number; close: () => void }) {
  const { save, busy, run } = useApp()
  const [side, setSide] = useState<Color>()
  const [amount, setAmount] = useState('')
  const { id, phase } = match
  const balance = clandestineBetBalance(save.coins, match)
  const stake = /^[0-9]+$/.test(amount) ? Number(amount) : 0
  const canBet = phase === 'open' && now < match.betCloseAt
  const chosenSide = match.player?.side ?? side
  const upcoming = phase === 'open' || phase === 'locked'
  const showWallet = canBet || (phase !== 'settled' && !!match.player)
  const showBoard = phase === 'live' || (phase === 'settled' && match.result?.outcome !== 'void')

  return <FullScreen title="Partie clandestine" close={close} wide={showBoard}>
    <div className="clandestine-panel" data-board={showBoard || undefined}>
      <div className="clandestine-details">
        <header className="clandestine-match-header">
          <div>
            <p className="kicker">Palier {TIER_NAMES[match.tier]}{match.test && ' · Test'}</p>
            <p className="clandestine-phase">{canBet ? <>Mises ouvertes <span className="timer">{countdown(match.betCloseAt - now)}</span></>
              : upcoming ? 'Mises closes' : phase === 'live' ? 'En direct' : 'Partie terminée'}</p>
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
            <span>{match.test ? 'Solde de test disponible' : 'Solde disponible'}</span>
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
  </FullScreen>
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
        {match.test && <div><dt>Solde de test</dt><dd><Price>{formatCoins(BigInt(CLANDESTINE_TEST_BALANCE) + recap.net)}</Price></dd></div>}
      </dl>
    </>}
    <button className="btn ink block" type="button" disabled={busy} onClick={async () => {
      if ((await run({ name: 'clandestineAcknowledge', id: match.id })).changed) close()
    }}>Compris</button>
  </section>
}

type LiveFrame = NonNullable<Awaited<ReturnType<typeof readClandestineFrame>>>

function LiveBoard({ id, finished, inline = false, paused = false }: {
  id: string; finished: boolean; inline?: boolean; paused?: boolean
}) {
  const { run } = useApp()
  const root = useRef<HTMLDivElement>(null)
  const playback = useRef({ ply: -1, continuous: false })
  const watched = useRef(false)
  const [visible, setVisible] = useState(!inline)
  const [display, setDisplay] = useState<{ frame: LiveFrame; animate: boolean }>()
  const [failed, setFailed] = useState(false)
  const active = visible && !paused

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
    if (!active) {
      cursor.continuous = false
      return
    }
    let mounted = true
    let inFlight = false
    async function tick() {
      if (inFlight || document.hidden) return
      inFlight = true
      try {
        const next = await readClandestineFrame(id, cursor.ply)
        if (!mounted || document.hidden) return
        if (next) {
          setDisplay({ frame: next, animate: cursor.continuous && cursor.ply >= 0 && next.ply === cursor.ply + 1 })
          cursor.ply = next.ply
          cursor.continuous = true
        }
        setFailed(false)
      } catch {
        if (mounted) setFailed(true)
      } finally { inFlight = false }
    }
    function visibilityChanged() {
      if (document.hidden) cursor.continuous = false
      else void tick()
    }
    void tick()
    const timer = finished ? undefined : window.setInterval(tick, 250)
    document.addEventListener('visibilitychange', visibilityChanged)
    return () => { mounted = false; window.clearInterval(timer); document.removeEventListener('visibilitychange', visibilityChanged) }
  }, [id, finished, active])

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
