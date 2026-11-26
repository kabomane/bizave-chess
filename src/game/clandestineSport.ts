import engine, { type Move } from '../chess/engine'
import { boardDecorations, calibratedLevel, calibratedNodeBudget, decorationPreference, moveDecorations, removeCapturedTile } from '../chess/automate'
import { captureSquare, moveMarker } from '../chess/moveSquares'
import { rollBotAppearance } from './botAppearance'
import type { TilePlacement } from './boardTiles'
import { botLevel } from './config'
import { seededRandom } from './economy'
import { encodeClandestineMove, releasedMoveCount, SPORT_VERSION, type SportJob, type TimedMove, type Timeline } from './clandestine'

const initialPosition = () => engine.fromFEN('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')

export const sportAppearanceSeed = (job: Pick<SportJob, 'appearanceSeed' | 'sportSeed'>) => job.appearanceSeed ?? (job.sportSeed ^ 0x41833d57)

function openingAppearance(position: ReturnType<typeof initialPosition>, seed: number) {
  const white = rollBotAppearance(position.b, 'w', seededRandom(seed))
  const black = rollBotAppearance(position.b, 'b', seededRandom(seed ^ 0xa511e9b3))
  const variants = white.variants.map((variant, square) => variant ?? black.variants[square])
  return { white, black, variants }
}

export function simulateClandestine(job: SportJob): Timeline {
  const legacy = job.sportVersion === 1
  if (!legacy && job.sportVersion !== SPORT_VERSION) throw new Error('Version du moteur clandestin indisponible.')
  const position = initialPosition()
  const levels = { w: botLevel(job.elo.w), b: botLevel(job.elo.b) }
  const random = seededRandom(job.sportSeed)
  const moveRandom = { w: seededRandom(job.sportSeed ^ 0x35b22c), b: seededRandom(job.sportSeed ^ 0x63622f) }
  const levelRandom = { w: seededRandom(job.sportSeed ^ 0x3a8bcd), b: seededRandom(job.sportSeed ^ 0x4709a1) }
  const cosmeticRandom = { w: seededRandom(job.sportSeed ^ 0x5c04e4), b: seededRandom(job.sportSeed ^ 0xa511e9b3) }
  const { white, black, variants } = openingAppearance(position, sportAppearanceSeed(job))
  let decorations = legacy ? undefined : boardDecorations(variants, white.tiles, black.tiles)
  const timing = seededRandom(job.timingSeed)
  const repetitions = new Map<string, number>()
  const moves: TimedMove[] = []
  let elapsed = 0
  while (true) {
    const legal = engine.legal(position)
    if (!legal.length) return engine.inCheck(position)
      ? { moves, elapsed, reason: 'Échec et mat', outcome: position.turn === 'w' ? 'b' : 'w' }
      : { moves, elapsed, reason: 'Pat', outcome: 'draw' }
    const key = engine.key(position)
    const occurrences = (repetitions.get(key) ?? 0) + 1
    repetitions.set(key, occurrences)
    // Both fighters claim their first eligible draw. Checkmate takes precedence.
    if (engine.insufficient(position)) return { moves, elapsed, reason: 'Matériel insuffisant', outcome: 'draw' }
    if (occurrences >= 3) return { moves, elapsed, reason: 'Triple répétition', outcome: 'draw' }
    if (position.half >= 100) return { moves, elapsed, reason: 'Règle des 50 coups', outcome: 'draw' }

    const side = position.turn
    const elo = job.elo[side]
    const choice = legacy
      ? engine.choose(position, levels[side], { maxNodes: 2_000 + (elo - 1000) * 10, random })?.move
      : engine.choose(position, calibratedLevel(elo, levelRandom[side]), {
        maxNodes: calibratedNodeBudget(elo), random: moveRandom[side],
        prefer: decorations && decorationPreference(decorations, cosmeticRandom[side]),
      })?.move
    const move = choice && legal.find(item => item.from === choice.from && item.to === choice.to && item.promo === choice.promo)
    if (!move) throw new Error('Coup clandestin illégal.')
    const complexity = Math.min(1, (legal.length - 1) / 36)
    const ordinary = .6 * (timing() + timing()) / 2 + .4 * complexity
    const variation = timing() < .15 ? timing() : ordinary
    elapsed += Math.round(500 + variation * 9000)
    moves.push([encodeClandestineMove(move), elapsed])
    if (decorations) decorations = moveDecorations(decorations, move, side)
    engine.make(position, move)
  }
}

export function clandestinePosition(timeline: Timeline | undefined, elapsed: number, appearanceSeed = 0, sportVersion = SPORT_VERSION) {
  const moves = timeline?.moves ?? []
  const ply = releasedMoveCount(moves, elapsed)
  const position = initialPosition()
  const { white, black, variants } = openingAppearance(position, appearanceSeed)
  const tiles: TilePlacement = { ...white.tiles, ...black.tiles }
  const themes = { w: white.theme, b: black.theme }
  let last: Pick<Move, 'from' | 'to' | 'flag'> | undefined
  let notation
  for (let index = 0; index < ply; index++) {
    const legal = engine.legal(position)
    const move = legal.find(item => encodeClandestineMove(item) === moves[index][0])
    if (!move) throw new Error('Coup clandestin impossible à restaurer.')
    if (index === ply - 1) {
      last = { from: move.from, to: move.to, flag: move.flag }
      notation = engine.san(position, move, legal)
    }
    if (move.captured) {
      const captured = captureSquare(move, position.turn)
      variants[captured] = null
      const owner = white.tiles?.[captured] ? 'w' : black.tiles?.[captured] ? 'b' : undefined
      if (sportVersion === 1 || removeCapturedTile(owner, position.turn)) delete tiles[captured]
    }
    moveMarker(variants, move, variants[move.from])
    engine.make(position, move)
  }
  return { position, ply, last, notation, variants, tiles, themes }
}
