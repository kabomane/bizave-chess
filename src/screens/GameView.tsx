import { useEffect, useRef, useState } from 'react'
import engine, { type Move, type PieceType } from '../chess/engine'
import { boardDecorations, thinkingDelay, type AutomateTurn } from '../chess/automate'
import { previewAbandonment } from '../game/abandonment'
import { BOARD_THEMES } from '../game/boardThemes'
import { cost, eloAfter, NAMES, plasticPercent } from '../game/config'
import { captureValue, seededRandom } from '../game/economy'
import { botTurnSeed, liveCollection } from '../game/match'
import { hourglassAt, type Hourglass } from '../game/hourglass'
import type { Game } from '../game/model'
import { clockDeadline, timeLeft, type MatchTimer } from '../game/timers'
import { Board, squareVariant } from '../ui/Board'
import { useApp } from '../ui/context'
import { FullScreen } from '../ui/FullScreen'
import { formatSuspension } from '../ui/matchSuspension'
import { balance, formatCoins, Icon, malusText, percent, PieceArt, PieceStack, Price, Seal, signed } from '../ui/primitives'

export function Intro({ game }: { game: Game }) {
  const { run, busy } = useApp()
  const white = game.me === 'w'
  const botTileCount = game.botTiles ? Object.keys(game.botTiles).length : 0
  const rare = game.fv.flatMap((variant, square) => {
    const letter = game.pos.b[square]
    return variant && letter ? [{ square, variant, type: letter.toLowerCase() as PieceType }] : []
  }).sort((a, b) => cost('q', b.variant) - cost('q', a.variant))
  const delay = rare.length ? 4300 + rare.length * 120 : 3700

  useEffect(() => {
    const timer = window.setTimeout(() => void run({ name: 'ready', id: game.id, ply: game.moves.length }), delay)
    return () => window.clearTimeout(timer)
  }, [delay, game.id, game.moves.length, run])

  return <section className="intro relative" aria-label="Tirage d’avant-partie">
    <div className="kicker text-center">Contre {game.bot.name}</div>
    <div className="dr" style={{ animationDelay: '.1s' }}>
      <div className="flip"><div className={'coin3d ' + (white ? 'to-w' : 'to-b')}>
        <span className="fw"><PieceArt type="k" variant={game.kingFinish?.variant} /></span><span className="fb"><PieceArt type="k" color="b" variant={game.kingFinish?.variant} /></span>
      </div></div>
      <div className="reveal" style={{ animationDelay: '1.25s' }}>
        <div className="dr-t">Tu joues les {white ? 'Blancs' : 'Noirs'}</div>
        <div className="dr-s">{white ? 'Tu as le trait.' : game.bot.name + ' ouvre la partie.'}</div>
        {game.botBoardTheme && <div className="dr-s">Terrain de l’Automate · {BOARD_THEMES[game.botBoardTheme].name}</div>}
        {botTileCount > 0 && <div className="dr-s">{botTileCount} {botTileCount === 1 ? 'dalle équipée' : 'dalles équipées'} côté Automate</div>}
      </div>
    </div>
    {rare.length > 0 && <div className="dr" style={{ animationDelay: '1.6s' }}>
      <div className="dr-k">Armée de collection</div>
      <div className="dr-pcs">{rare.map((piece, index) => <span className="intro-piece" key={piece.square} style={{ animationDelay: (1.85 + index * .12) + 's' }}>
        <PieceArt type={piece.type} color={white ? 'b' : 'w'} variant={piece.variant} />
      </span>)}</div>
      <div className="dr-s">Primes de capture multipliées sur ces pièces.</div>
    </div>}
    <button className="absolute inset-0" disabled={busy} aria-label="Passer le tirage" onClick={() => void run({ name: 'ready', id: game.id, ply: game.moves.length })} />
  </section>
}

export function GameView({ game, ended }: { game: Game; ended: boolean }) {
  const { save, settings, setSettings, run, busy, clearError } = useApp()
  const [menu, setMenu] = useState<'main' | 'resign' | null>(null)
  const [promotion, setPromotion] = useState<{ ply: number; choices: Move[] } | null>(null)
  const pending = promotion?.ply === game.moves.length ? promotion.choices : null
  const moves = useRef<HTMLDivElement>(null)
  const myTurn = game.pos.turn === game.me
  const enemy = game.me === 'w' ? 'b' : 'w'
  const coll = liveCollection(game, save.pieces)
  const gain = captureValue(game)
  const lostValue = game.lost.reduce((total, piece) => total + piece.w, 0)
  const tileBonuses = game.tiles?.bonuses ?? 0
  const tilePenalties = game.tiles?.penalties ?? 0
  const ply = game.moves.length
  const check = engine.inCheck(game.pos)
  const timer = game.clocks[game.me]
  const activeClock = game.clandestine?.hourglass
  const botPrepared = !!game.clandestine?.botMove

  useEffect(() => {
    if (myTurn || ended || botPrepared) return
    let done = false
    let worker: Worker | undefined
    let timeout: number | undefined
    let delay: number | undefined
    const start = performance.now()
    const seed = game.clandestine ? botTurnSeed(game) : crypto.getRandomValues(new Uint32Array(1))[0]
    const thinking = thinkingDelay(structuredClone(game.pos), seededRandom(seed ^ 0x2c1b3c6d))
    const byId = new Map(save.pieces.map(piece => [piece.id, piece]))
    const variants = game.pos.b.map((piece, square) => piece ? squareVariant(game, byId, square) : null)
    const decorations = game.me === 'w' ? boardDecorations(variants, game.tiles?.board, game.botTiles)
      : boardDecorations(variants, game.botTiles, game.tiles?.board)
    const turn: AutomateTurn = { position: game.pos, elo: game.bot.elo, decorations, seed, lastTo: game.last?.to ?? -1 }
    const fallback = () => engine.choose(structuredClone(game.pos), { depth: 1, q: 4, temp: 30, rate: 0, margin: 0, time: 0 },
      { maxNodes: 5000, random: seededRandom(seed ^ 0x35b22c) })?.move
    let attempts = 0
    function complete(move?: Move | null) {
      if (done) return
      window.clearTimeout(timeout)
      worker?.terminate()
      if (game.clandestine && !move && attempts < 2) {
        launch()
        return
      }
      done = true
      if (game.clandestine) {
        void run({ name: 'activeBotPlan', id: game.id, ply, move: move ?? null })
        return
      }
      const selected = move ?? fallback()
      if (!selected) return
      delay = window.setTimeout(() => {
        void run({ name: 'move', id: game.id, ply, by: 'bot', move: selected })
      }, Math.max(0, thinking - (performance.now() - start)))
    }
    function launch() {
      attempts++
      try {
        const current = new Worker(new URL('../chess/bot.worker.ts', import.meta.url), { type: 'module' })
        worker = current
        current.onmessage = (event: MessageEvent<Move | null>) => { if (worker === current) complete(event.data) }
        current.onerror = () => { if (worker === current) complete() }
        current.onmessageerror = () => { if (worker === current) complete() }
        current.postMessage(turn)
        timeout = window.setTimeout(() => complete(), 15_000)
      } catch {
        complete()
      }
    }
    launch()
    return () => {
      done = true
      worker?.terminate()
      window.clearTimeout(timeout)
      window.clearTimeout(delay)
    }
  }, [game.id, myTurn, ply, run, ended, botPrepared])

  useEffect(() => {
    const list = moves.current
    if (!list) return
    if (window.matchMedia('(min-width: 960px)').matches) list.scrollTop = list.scrollHeight
    else list.scrollLeft = list.scrollWidth
  }, [ply])

  async function submit(move: Move) {
    if ((await run({ name: 'move', id: game.id, ply, by: 'player', move })).changed) setPromotion(null)
  }

  function chooseMove(choices: Move[]) {
    if (choices.length > 1) {
      clearError()
      setPromotion({ ply, choices })
    }
    else void submit(choices[0])
  }

  const abandonment = !ended && menu === 'resign' ? previewAbandonment(save, game) : undefined
  const resignationElo = eloAfter(save.elo, game.bot, 'loss', save.stats.games) - save.elo

  return <div id="gameview">
    <header className="gtop">
      <button className="icon-btn" disabled={ended} onClick={() => { clearError(); setMenu('main') }} aria-label="Menu de partie"><Icon name="dots" /></button>
      <div className="mid">{ended ? 'Partie terminée' : (activeClock ? 'Clandestine · coup ' : 'Coup ') + (Math.floor(ply / 2) + 1)}</div>
      <button className="icon-btn" aria-label="Sons" aria-pressed={settings.sound} onClick={() => setSettings({ sound: !settings.sound })}>
        <Icon name={settings.sound ? 'sound' : 'mute'} />
      </button>
    </header>
    <div className="main">
      <div className="pbar">
        <div className="who"><Seal bot={game.bot} small /><div className="min-w-0">
          <div className="nm">{game.bot.name}<i className={'turn' + (!myTurn && !ended ? ' on' : '')} />
            <span className="think" hidden={myTurn || ended} aria-label="L’Automate réfléchit"><i /><i /><i /></span>
          </div><div className="sub">{game.bot.elo} ELO</div>{activeClock && <HourglassReadout clock={activeClock} color={enemy} ended={ended} label="Sablier de l’Automate" />}
        </div></div>
        <div className="caps" aria-label="Pièces perdues"><PieceStack pieces={game.lost} color={game.me} />
          {game.lost.length > 0 && <span className="gain neg num">{lostValue ? signed(-lostValue) : '0'}</span>}
        </div>
      </div>
      <div className="boardwrap"><Board game={game} pieces={save.pieces} blocked={ended || busy || !!menu || !!pending} move={chooseMove} /></div>
      <div className="pbar">
        <div className="who"><div className={'you' + (game.me === 'b' ? ' dark' : '')}>V</div><div className="min-w-0">
          <div className="nm">Vous<i className={'turn' + (myTurn && !ended ? ' on' : '')} />{check && myTurn && <span className="check-flag">échec</span>}</div>
          {activeClock && <HourglassReadout clock={activeClock} color={game.me} ended={ended} label="Ton sablier" />}
          {timer && <PlayerClock timer={timer} id={game.id} ply={ply} />}
          <div className="sub" id="engaged">
            {coll > 0 ? <>bonus <b>{percent(coll)}</b></> : game.coll > 0 && 'bonus perdu'}
            {(coll > 0 || game.coll > 0) && game.plastic > 0 && ' · '}
            {game.plastic > 0 && <>plastique <b className="m">{malusText(plasticPercent(game.plastic))}</b></>}
          </div>
        </div></div>
        <div className="caps" aria-label="Pièces capturées"><PieceStack pieces={game.captures} color={enemy} />
          {game.captures.length > 0 && <Price className="gain">+{gain}</Price>}
        </div>
      </div>
    </div>
    <aside className="side"><h2 className="desktop-moves-title">Coups joués</h2><div className="moves num" ref={moves} tabIndex={0} aria-label="Historique des coups">
      {ply ? <MoveList notation={game.moves} /> : <span className="moves-empty">{myTurn ? 'À toi d’ouvrir la partie.' : game.bot.name + ' ouvre la partie.'}</span>}
    </div></aside>
    {pending && !ended && <FullScreen title="Promotion">
      <p className="detail-meta">Choisis la nouvelle pièce.</p>
      <div className="promo">{pending.map(option => option.promo && <button key={option.promo} disabled={busy} onClick={() => void submit(option)} aria-label={'Promouvoir en ' + NAMES[option.promo].toLowerCase()}>
        <PieceArt type={option.promo} color={game.me} variant={squareVariant(game, new Map(save.pieces.map(piece => [piece.id, piece])), option.from)} />
      </button>)}</div>
      <div className="promo-l">{pending.map(option => option.promo && <span key={option.promo}>{NAMES[option.promo]}</span>)}</div>
    </FullScreen>}
    {!ended && menu === 'main' && <FullScreen title="Partie en cours" close={() => setMenu(null)}>
      <p className="detail-meta">Contre {game.bot.name}</p>
      <div className="list">
        <div className="row"><span className="grow">Pièces engagées</span><b className="num">{game.engaged}</b></div>
        <div className="row"><span className="grow">Primes de capture</span><Price>+{gain}</Price></div>
        {coll > 0 && <div className="row"><span className="grow">Bonus de collection</span><b className="num">{percent(coll)}</b></div>}
        {game.plastic > 0 && <div className="row"><span className="grow">Malus plastique</span><b className="num neg">{malusText(plasticPercent(game.plastic))}</b></div>}
        {tileBonuses > 0 && <div className="row"><span className="grow">Primes des dalles</span><Price>+{formatCoins(tileBonuses)}</Price></div>}
        {tilePenalties > 0 && <div className="row"><span className="grow">Malus des dalles</span><Price className="neg">−{formatCoins(tilePenalties)}</Price></div>}
      </div>
      <div className="acts"><button className="btn line block" onClick={() => setMenu(null)}>Reprendre</button>
        <button className="btn danger block" onClick={() => setMenu('resign')}><Icon name="flag" />Abandonner</button></div>
    </FullScreen>}
    {abandonment && <FullScreen title="Abandonner ?" close={() => setMenu('main')}>
      <p className="detail-meta">Tu gardes tes primes de capture. Les bonus de dalles sont annulés. Les malus restent appliqués.</p>
      <div className="list">
        {game.kingFinish && <div className="row"><span className="grow">Finition du roi</span><span className="neg">Perdue</span></div>}
        {game.clandestine && <div className="row"><span className="grow">Frais clandestins</span><Price>{formatCoins(game.clandestine.fees)}</Price></div>}
        <div className="row"><span className="grow">Abandons consécutifs avec celui-ci</span><b className="num">{abandonment.count}</b></div>
        <div className="row"><span className="grow">Multiplicateur</span><b className="num">×{formatCoins(abandonment.multiplier)}</b></div>
        <div className="row"><span className="grow">Pénalité d’abandon</span><Price className="neg">{signed(-abandonment.penalty)}</Price></div>
        <div className="row"><span className="grow">Suspension de jeu</span><b className="num">{formatSuspension(abandonment.durationMs)}</b></div>
        <div className="row"><span className="grow">Elo</span><b className="num neg">{signed(resignationElo)}</b></div>
        <div className="row"><span className="grow">Solde après abandon</span><b className={'num ' + (abandonment.balance < 0 ? 'neg' : '')}>{balance(abandonment.balance)}</b></div>
      </div>
      <div className="acts">
        <button className="btn danger block" disabled={busy} onClick={() => void run({ name: 'resign', id: game.id, ply })}>Abandonner la partie</button>
        <button className="btn line block" onClick={() => setMenu(null)}>Continuer à jouer</button>
      </div>
    </FullScreen>}
  </div>
}

function HourglassReadout({ clock, color, ended, label }: { clock: Hourglass; color: 'w' | 'b'; ended: boolean; label: string }) {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (ended) return
    const tick = () => setNow(previous => Math.max(previous, Date.now()))
    tick()
    const timer = window.setInterval(tick, 200)
    document.addEventListener('visibilitychange', tick)
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', tick) }
  }, [ended])
  const remaining = ended ? clock.remaining : hourglassAt(clock, now)
  const runningSeconds = Math.ceil(remaining[clock.side] / 1000)
  const seconds = color === clock.side ? runningSeconds : (remaining.w + remaining.b) / 1000 - runningSeconds
  const display = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
  return <span className={`player-clock num${seconds <= 10 ? ' neg' : ''}`} role="timer" aria-label={label}
    data-running={!ended && clock.side === color || undefined}><Icon name="clock" />{display}</span>
}

function PlayerClock({ timer, id, ply }: { timer: MatchTimer; id: string; ply: number }) {
  const { run } = useApp()
  const [now, setNow] = useState(Date.now)
  const deadline = clockDeadline(timer)

  useEffect(() => {
    if (deadline === null) return
    let wake: number | undefined
    let checking = false
    function tick() {
      window.clearTimeout(wake)
      if (deadline === null) return
      const time = Date.now()
      setNow(time)
      const remaining = deadline - time
      if (remaining <= 0 && !checking) {
        checking = true
        void run({ name: 'timeout', id, ply }).finally(() => { checking = false })
      }
      wake = window.setTimeout(tick, remaining > 0 ? (remaining % 1000 || 1000) : 1000)
    }
    tick()
    document.addEventListener('visibilitychange', tick)
    window.addEventListener('pageshow', tick)
    window.addEventListener('focus', tick)
    return () => {
      window.clearTimeout(wake)
      document.removeEventListener('visibilitychange', tick)
      window.removeEventListener('pageshow', tick)
      window.removeEventListener('focus', tick)
    }
  }, [deadline, id, ply, run])

  const seconds = Math.ceil(timeLeft(timer, now) / 1000)
  const display = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
  return <span className={'player-clock num' + (deadline !== null && seconds <= 10 ? ' neg' : '')}
    role="timer" aria-label="Temps restant" data-running={deadline !== null || undefined}>
    <Icon name="clock" />{display}
  </span>
}

export function MoveList({ notation }: { notation: string[] }) {
  return notation.flatMap((text, index) => index % 2 ? [] : [
    <span key={index}><i>{index / 2 + 1}.</i>{text}{notation[index + 1] && ' ' + notation[index + 1]}</span>,
  ])
}
