import { thinkingDelay } from '../chess/automate'
import engine, { type Color, type Position, type Promotion } from '../chess/engine'
import { captureSquare, moveMarker } from '../chess/moveSquares'
import { ABANDONMENT_REASON, previewAbandonment } from './abandonment'
import type { BoardTheme } from './boardThemes'
import { rollBotAppearance } from './botAppearance'
import { applyTileCapture, createMatchTiles, matchTiles, TILE_CATALOG } from './boardTiles'
import { BACK_RANK, collectionRate, CONFIG, cost, eloAfter, isCollection, kingPrize, matchBot, plasticPercent, SLOTS, type Result } from './config'
import { createHourglass, hourglassDeadline, switchHourglass } from './hourglass'
import { captureValue, seededRandom, equippedKing, newPiece, plasticLoss, reserve } from './economy'
import type { Game, Lineup, Piece, Preset, Save, Summary } from './model'
import { completeClockTurn, emptyClocks, engageTimer, settleTimer, startClock, stopClocks, TIMEOUT_REASON, timedOutSide } from './timers'

export function makeLineup(save: Save, preset: Preset): Lineup {
  const valueOrder = preset === 'valuable' ? -1 : 1
  const available = reserve(save).sort((a, b) => valueOrder * (cost(a.type, a.variant) - cost(b.type, b.variant)) || a.id - b.id)
  const used = new Set<number>()
  const lineup: Lineup = {}
  for (const [square, type] of SLOTS) {
    if (type === 'k') continue
    const piece = available.find(item => item.type === type && !used.has(item.id) &&
      (preset !== 'safe' || !collectionRate(item.type, item.variant)))
    if (!piece) continue
    used.add(piece.id)
    lineup[square] = piece.id
  }
  return lineup
}

export function validLineup(save: Save, selection = save.lineup): Lineup {
  if (!selection) return makeLineup(save, 'full')
  const used = new Set<number>()
  const lineup: Lineup = {}
  for (const [square, type] of SLOTS) {
    if (type === 'k') continue
    const id = selection[square]
    if (id == null || used.has(id) || !save.pieces.some(piece => piece.id === id && piece.type === type && piece.status === 'reserve')) continue
    lineup[square] = id
    used.add(id)
  }
  return lineup
}

export function beginMatch(save: Save, id: string, now: number, random = Math.random, active?: {
  side: Color; bot: Game['bot']; seed: number; fees: number; theme: BoardTheme; lineup: Lineup
}): Game {
  const me = active?.side ?? (random() < .5 ? 'w' : 'b')
  const foe = me === 'w' ? 'b' : 'w'
  const b: Position['b'] = Array(128).fill(null)
  const myBack = me === 'w' ? 0 : 7
  const myPawn = me === 'w' ? 1 : 6
  for (let file = 0; file < 8; file++) {
    b[(7 - myBack) * 16 + file] = foe === 'w' ? BACK_RANK[file].toUpperCase() : BACK_RANK[file]
    b[(7 - myPawn) * 16 + file] = foe === 'w' ? 'P' : 'p'
  }
  const appearance = rollBotAppearance(b, foe, random)
  const king = equippedKing(save)
  const lineup = active?.lineup ?? validLineup(save)
  const clocks = emptyClocks()
  if (!active) clocks[me] = engageTimer(save)
  const game: Game = {
    id, me, special: appearance.special, startedAt: now, bot: active?.bot ?? matchBot(save.elo), intro: !active, clocks, boardTheme: active?.theme ?? save.boardCollection.equipped,
    tiles: matchTiles(save.boardTiles, me), botBoardTheme: appearance.theme, botTiles: appearance.tiles,
    pos: { b, turn: 'w', castle: { K: false, Q: false, k: false, q: false }, ep: -1, half: 0, full: 1, kings: { w: 4, b: 116 } },
    ids: Array(128).fill(null), fv: appearance.variants, moves: [], reps: {},
    captures: [], lost: [], consumed: 0, transformedValue: 0, last: null, engaged: 0, plastic: 0, coll: 0,
  }
  if (active) {
    const ids = new Set([...Object.values(lineup), king?.id])
    game.clandestine = { seed: active.seed, fees: active.fees, hourglass: createHourglass(now),
      inventory: structuredClone(save.pieces.filter(piece => ids.has(piece.id))), tiles: structuredClone(save.boardTiles) }
  }
  if (king) {
    game.kingFinish = { id: king.id, variant: king.variant, streak: king.kingStreak ?? 0 }
    king.status = 'engaged'
  }
  b[myBack * 16 + 4] = me === 'w' ? 'K' : 'k'
  save.lineup = lineup
  const byId = new Map(save.pieces.map(piece => [piece.id, piece]))
  for (const [square, type] of SLOTS) {
    if (type === 'k') continue
    const piece = byId.get(lineup[square] ?? -1)
    if (!piece) continue
    const file = square.charCodeAt(0) - 97
    const index = (square[1] === '1' ? myBack : myPawn) * 16 + file
    b[index] = me === 'w' ? type.toUpperCase() : type
    game.ids[index] = { id: piece.id }
    piece.status = 'engaged'
    game.engaged++
    game.plastic += Number(piece.variant === 'plastique')
    game.coll += collectionRate(piece.type, piece.variant)
  }
  game.pos.castle = { K: b[7] === 'R', Q: b[0] === 'R', k: b[119] === 'r', q: b[112] === 'r' }
  game.reps[engine.key(game.pos)] = 1
  return game
}

export function liveCollection(game: Game, pieces: Piece[]) {
  const byId = new Map(pieces.map(piece => [piece.id, piece]))
  return game.ids.reduce((total, entry) => {
    if (!entry) return total
    if ('promo' in entry) return total + collectionRate('p', entry.variant)
    const piece = byId.get(entry.id)
    return total + (piece ? collectionRate(piece.type, piece.variant) : 0)
  }, 0)
}

export function readyMatch(game: Game, now: number) {
  game.intro = false
  const end = finished(game)
  if (!end) startClock(game.clocks, game.pos.turn, now)
  return end
}

export function playMove(save: Save, game: Game, requested: { from: number; to: number; promo?: Promotion | null }, now: number) {
  if (game.intro || timedOut(game, now)) return undefined
  const { pos } = game
  const side = pos.turn
  const legal = engine.legal(pos)
  const move = legal.find(candidate => candidate.from === requested.from && candidate.to === requested.to &&
    candidate.promo === (requested.promo ?? null))
  if (!move) return undefined
  const notation = engine.san(pos, move, legal)
  const mine = pos.turn === game.me
  if (move.captured) {
    const captured = captureSquare(move, pos.turn)
    if (game.tiles) applyTileCapture(save.boardTiles, game.tiles, game.me, captured, mine)
    if (mine) {
      const botTiles = game.botTiles
      const capturedTile = botTiles?.[captured]
      if (botTiles && capturedTile) {
        const tiles = game.tiles ??= createMatchTiles()
        tiles.bonuses += TILE_CATALOG[capturedTile].penalty
        delete botTiles[captured]
      }
      game.captures.push({ t: move.captured.toLowerCase() as Piece['type'], v: game.fv[captured] ?? 'bois' })
    } else {
      const taken = game.ids[captured]
      if (taken && 'promo' in taken) game.lost.push({ t: taken.promo, v: taken.variant, w: 0 })
      if (taken && 'id' in taken) {
        const piece = save.pieces.find(item => item.id === taken.id)
        if (piece) {
          game.lost.push({ t: piece.type, v: piece.variant, w: cost(piece.type, piece.variant) })
          save.pieces = save.pieces.filter(item => item.id !== piece.id)
        }
      }
    }
    game.ids[captured] = null
    game.fv[captured] = null
  }

  if (mine) {
    let entry = game.ids[move.from]
    if (move.promo && entry && 'id' in entry) {
      const pawnId = entry.id
      const piece = save.pieces.find(item => item.id === pawnId)
      if (piece) {
        entry = { promo: move.promo, pawnId, variant: piece.variant }
        game.consumed++
        game.transformedValue += cost(piece.type, piece.variant)
        save.pieces = save.pieces.filter(item => item.id !== pawnId)
      }
    }
    moveMarker(game.ids, move, entry)
  } else {
    moveMarker(game.fv, move, game.fv[move.from])
  }

  engine.make(pos, move)
  game.moves.push(notation)
  game.last = { from: move.from, to: move.to, flag: move.flag }
  const key = engine.key(pos)
  game.reps[key] = (game.reps[key] ?? 0) + 1
  const end = finished(game)
  if (game.clandestine) {
    game.clandestine.hourglass = switchHourglass(game.clandestine.hourglass, now)
    delete game.clandestine.botMove
  } else {
    completeClockTurn(game.clocks, side, now)
    if (!end) startClock(game.clocks, pos.turn, now)
  }
  return { notation, capture: !!move.captured, mine, end }
}

export function finished(game: Game): [Result, string] | undefined {
  const { pos } = game
  if (!engine.legal(pos).length) {
    if (engine.inCheck(pos)) return [pos.turn === game.me ? 'loss' : 'win', 'Échec et mat']
    return ['draw', 'Pat']
  }
  if (pos.half >= 100) return ['draw', 'Règle des 50 coups']
  if (game.reps[engine.key(pos)] >= 3) return ['draw', 'Triple répétition']
  if (engine.insufficient(pos)) return ['draw', 'Matériel insuffisant']
}

export function timedOut(game: Game, now: number): [Result, string] | undefined {
  if (game.intro) return
  const hourglass = game.clandestine?.hourglass
  const side = hourglass ? (now >= hourglassDeadline(hourglass) ? hourglass.side : undefined)
    : timedOutSide(game.clocks, game.pos.turn, now)
  if (side) return [side === game.me ? 'loss' : 'win', TIMEOUT_REASON]
}

export const botTurnSeed = (game: Game) => (game.clandestine!.seed + Math.imul(game.moves.length + 1, 0x9e3779b9)) >>> 0

export function activeBotDue(game: Game) {
  return game.clandestine!.hourglass.since + thinkingDelay(structuredClone(game.pos), seededRandom(botTurnSeed(game) ^ 0x2c1b3c6d))
}

export function settleMatch(save: Save, game: Game, result: Result, why: string, now: number): Summary {
  const abandonment = why === ABANDONMENT_REASON ? previewAbandonment(save, game) : undefined
  const suspendedUntil = abandonment && now + abandonment.durationMs
  if (abandonment && ![abandonment.penalty, abandonment.total, abandonment.balance, suspendedUntil].every(Number.isSafeInteger)) {
    throw new RangeError('Sanction d’abandon hors capacité.')
  }
  stopClocks(game.clocks, now)
  const capGain = abandonment?.capGain ?? captureValue(game)
  const winGain = result === 'win' ? game.clandestine?.fees ?? game.bot.reward : 0
  const base = capGain + winGain
  const coll = abandonment ? 0 : liveCollection(game, save.pieces)
  const collGain = Math.round(base * coll / 100)
  const malusLoss = abandonment?.malusLoss ?? plasticLoss(base, game.plastic)
  const penalty = abandonment?.penalty ?? 0
  const tiles = game.tiles && {
    bonuses: abandonment ? 0 : game.tiles.bonuses, penalties: game.tiles.penalties, destroyed: game.tiles.destroyed, lostValue: game.tiles.lostValue,
  }
  let kingFinish: Summary['kingFinish']
  const equipped = game.kingFinish
  const king = equipped && save.pieces.find(piece => piece.id === equipped.id && piece.type === 'k' && piece.status === 'engaged')
  if (equipped && king) {
    const streak = result === 'win' ? equipped.streak + 1 : 0
    const lostValue = result === 'loss' ? cost('k', equipped.variant) : 0
    kingFinish = { variant: equipped.variant, streak, bonus: result === 'win' ? kingPrize(equipped.variant, equipped.streak) : 0, lostValue }
    if (result === 'loss') {
      save.pieces = save.pieces.filter(piece => piece.id !== king.id)
      if (save.kingFinishId === king.id) delete save.kingFinishId
    } else {
      king.kingStreak = streak
    }
  }
  const preTimerTotal = abandonment?.total ?? base + collGain - malusLoss + (kingFinish?.bonus ?? 0) + (tiles ? tiles.bonuses - tiles.penalties : 0)
  const ownClock = game.clocks[game.me]
  const timer = ownClock ? settleTimer(save, ownClock, result, preTimerTotal, result === 'loss' && why === TIMEOUT_REASON) : undefined
  const total = preTimerTotal + (timer?.bonus ?? 0)
  const replace = game.transformedValue + game.lost.reduce((sum, piece) => sum + piece.w, 0)
  const newElo = eloAfter(save.elo, game.bot, result, save.stats.games)
  const gained = game.ids.flatMap(entry => {
    if (!entry || !('promo' in entry)) return []
    const piece = newPiece(save, entry.promo, 'promotion', entry.variant, now)
    return [{ t: piece.type, v: piece.variant }]
  })
  const opponent = game.me === 'w' ? 'b' : 'w'
  const opponentFinish = game.fv[game.pos.kings[opponent]]
  const wonKingFinish = result === 'win' && opponentFinish && isCollection(opponentFinish) ? opponentFinish : undefined
  if (wonKingFinish) newPiece(save, 'k', 'victoire', wonKingFinish, now)

  for (const piece of save.pieces) {
    if (piece.status === 'engaged') piece.status = 'reserve'
  }
  if (game.clandestine && !Number.isSafeInteger(save.coins + total)) throw new Error('Solde clandestin hors capacité.')
  save.coins += total
  if (suspendedUntil !== undefined) save.suspendedUntil = suspendedUntil
  const stats = save.stats
  stats.games++
  stats[{ win: 'wins', loss: 'losses', draw: 'draws' }[result] as 'wins' | 'losses' | 'draws']++
  stats.earned += total
  stats.captures += game.captures.length
  stats.lost += game.lost.length
  stats.promos += gained.length
  const summary: Summary = {
    id: game.id, date: now, result, why, bot: game.bot.name, elo: game.bot.elo,
    net: total - replace - (tiles?.lostValue ?? 0) - (kingFinish?.lostValue ?? 0) - (timer?.usageCost ?? 0) - (timer?.increment?.usageCost ?? 0),
    eloBefore: save.elo, eloAfter: newElo, dElo: newElo - save.elo, me: game.me, special: game.special,
    moves: game.moves.length, notation: game.moves, capGain, winGain, coll, collGain,
    plastic: game.plastic, malus: plasticPercent(game.plastic) / 100, malusLoss, penalty, total, replace, tiles, kingFinish, wonKingFinish, timer,
    captures: game.captures, lost: game.lost, consumed: game.consumed, gained, reserveNow: reserve(save).length,
  }
  save.elo = newElo
  save.eloPeak = Math.max(save.eloPeak, newElo)
  save.game = null
  save.lineup = validLineup(save)
  save.lastSummary = summary
  const { id, date, bot, elo, dElo, net } = summary
  if (game.clandestine) {
    summary.kind = 'clandestineActive'
    summary.clandestineFees = game.clandestine.fees
  }
  save.history = [{ id, date, bot, elo, dElo, net, result, why, kind: summary.kind }, ...save.history].slice(0, CONFIG.historyLimit)
  return summary
}
