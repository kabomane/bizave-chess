import engine, { type Color, type Level, type Move, type MovePrior, type MovePreference, type Position } from './engine'
import { captureSquare, castleRookMove } from './moveSquares'
import { isCollection, type Variant } from '../game/config'
import type { TilePlacement } from '../game/boardTiles'
import { bookCandidates, drawBookMove } from './book'
import niveaux from './niveaux.json'

const ramp = (elo: number, start: number, end: number) => Math.min(1, Math.max(0, (elo - start) / (end - start)))
const roundSample = (value: number, random: () => number) => Math.floor(value) + Number(random() < value % 1)

// ===== Profil humain (moteur v3) =====
export const MIN_ELO = 400
export const MAX_ELO = 2000

/** Force interne t ∈ [0, 1] pour un Elo affiché, lue dans la table produite par le banc de calibration. */
export function strength(elo: number) {
  const points = niveaux.points as [number, number][]
  if (elo <= points[0][0]) return points[0][1]
  for (let index = 1; index < points.length; index++) {
    const [x1, y1] = points[index]
    const [x0, y0] = points[index - 1]
    if (elo <= x1) return y0 + (y1 - y0) * (elo - x0) / (x1 - x0)
  }
  return points[points.length - 1][1]
}

export function automateLevel(elo: number, random: () => number): Level {
  const t = strength(elo)
  const nominal = MIN_ELO + t * (MAX_ELO - MIN_ELO)
  const expert = ramp(t, .80, 1)
  const depth = roundSample(1 + ramp(nominal, 400, 800) + ramp(nominal, 700, 1200) + ramp(nominal, 1100, 1600) +
    ramp(nominal, 1500, 2000) + 2 * expert, random)
  // Once enabled, the tactical extension stays short so it cannot crowd out the deeper main search.
  const q = roundSample(.55 + 3.45 * ramp(nominal, 400, 900), random)
  // Introduce the opponent's reply gradually in the short search.
  const reply = ramp(nominal, 900, 1250)
  const blind = reply === 1 || (reply > 0 && random() < reply) ? 2 : 1
  return {
    human: true, depth, q,
    temp: Math.round((60 * .12 ** t + 4) * (1 - .28 * expert)),
    miss: Math.round(.65 * (.38 * (1 - t) ** 1.4 + .03) * 1000) / 1000,
    blind,
    natural: Math.round((1 - .6 * t) * 100) / 100,
    rate: 0, margin: 0, time: 0,
  }
}

/** Budget de recherche par coup, avec une marge supplémentaire pour les paliers experts. */
export function automateBudget(elo: number) {
  const t = strength(elo)
  return Math.round(4_000 + 96_000 * t + 45_000 * ramp(t, .80, 1) ** 2)
}

/** Bonus en centipions pour les coups qu'un humain regarde en premier. */
export function naturalPrior(lastTo = -1): MovePrior {
  return (position, move) => {
    const type = move.piece.toLowerCase()
    const white = position.turn === 'w'
    const ply = (position.full - 1) * 2 + (white ? 0 : 1)
    const rank = (square: number) => white ? square >> 4 : 7 - (square >> 4)
    const file = (square: number) => square & 7
    let bonus = 0
    if (move.captured) bonus += 20
    if (move.captured && move.to === lastTo) bonus += 25
    if (move.flag === 'k' || move.flag === 'q') bonus += 30
    if (ply < 20) {
      if ((type === 'n' || type === 'b') && rank(move.from) === 0) bonus += 20
      if (type === 'p' && (file(move.from) === 3 || file(move.from) === 4)) bonus += 15
      if (type === 'n' && (file(move.to) === 0 || file(move.to) === 7)) bonus -= 25
      if (type === 'p' && (file(move.from) === 0 || file(move.from) === 7)) bonus -= 20
      if (type === 'q') bonus -= 15
      if (type === 'k' && !move.flag) bonus -= 30
    }
    return bonus
  }
}

export type AutomateRandoms = { level: () => number; move: () => number; book: () => number; cosmetic: () => number }

/**
 * Coup de l'Automate, identique en solo et en clandestine :
 * 1. livre humain du niveau, avec les préférences de finitions et de dalles entre coups du livre aussi fréquents ;
 * 2. sinon recherche et modèle d'erreur humain, puis vérification tactique des préférences.
 */
export function automateMove(position: Position, elo: number, randoms: AutomateRandoms, decorations?: Decorations, lastTo = -1): Move | undefined {
  const prefer = decorations && decorationPreference(decorations, randoms.cosmetic)
  const candidates = bookCandidates(position, elo)
  if (candidates) {
    const drawn = drawBookMove(candidates, randoms.book)
    const alternatives = candidates.filter(candidate => candidate !== drawn && candidate.weight >= drawn.weight / 2).map(candidate => candidate.move)
    const preferred = alternatives.length ? prefer?.(position, drawn.move, alternatives) : undefined
    return preferred && engine.confirmBookPreference(position, drawn.move, preferred, automateBudget(elo)) ? preferred : drawn.move
  }
  return engine.choose(position, automateLevel(elo, randoms.level), {
    maxNodes: automateBudget(elo), random: randoms.move, prefer, prior: naturalPrior(lastTo),
  })?.move
}

/** Temps de réflexion affiché en solo (purement visuel : ne change ni le coup ni la force). */
export function thinkingDelay(position: Position, random: () => number) {
  const legal = engine.legal(position).length
  if (legal <= 1) return 350
  const complexity = Math.min(1, (legal - 1) / 36)
  const ordinary = .6 * (random() + random()) / 2 + .4 * complexity
  return Math.round(450 + (random() < .12 ? random() : ordinary) * 2600)
}

export type Decorations = { finishes: Set<number>; tiles: Map<number, Color> }
export type AutomateTurn = { position: Position; elo: number; decorations: Decorations; seed: number; lastTo?: number }

export function boardDecorations(variants: (Variant | null)[], whiteTiles?: TilePlacement, blackTiles?: TilePlacement): Decorations {
  const finishes = new Set<number>()
  variants.forEach((variant, square) => { if (variant && isCollection(variant)) finishes.add(square) })
  const tiles = new Map<number, Color>()
  for (const square of Object.keys(whiteTiles ?? {})) tiles.set(Number(square), 'w')
  for (const square of Object.keys(blackTiles ?? {})) tiles.set(Number(square), 'b')
  return { finishes, tiles }
}

export function removeCapturedTile(owner: Color | undefined, attacker: Color) {
  return owner !== attacker
}

export function moveDecorations(decorations: Decorations, move: Move, side: Color): Decorations {
  const finishes = new Set(decorations.finishes)
  const tiles = new Map(decorations.tiles)
  if (move.captured) {
    const captured = captureSquare(move, side)
    finishes.delete(captured)
    if (removeCapturedTile(tiles.get(captured), side)) tiles.delete(captured)
  }
  if (finishes.delete(move.from)) finishes.add(move.to)
  const rook = castleRookMove(move)
  if (rook && finishes.delete(rook.from)) finishes.add(rook.to)
  return { finishes, tiles }
}

function specialValue(decorations: Decorations, square: number) {
  return Number(decorations.finishes.has(square)) + Number(decorations.tiles.has(square))
}

function preferenceScore(position: Position, move: Move, decorations: Decorations) {
  const side = position.turn
  const capture = move.captured ? specialValue(decorations, captureSquare(move, side)) : 0
  const after = moveDecorations(decorations, move, side)
  const undo = engine.make(position, move)
  let exposure = 0
  try {
    for (const reply of engine.legal(position)) {
      if (!reply.captured) continue
      // The opponent can take only one piece on the next turn.
      exposure = Math.max(exposure, specialValue(after, captureSquare(reply, position.turn)))
    }
  } finally { engine.unmake(position, undo) }
  return capture - exposure
}

export function decorationPreference(decorations: Decorations, random: () => number): MovePreference | undefined {
  if (!decorations.finishes.size && !decorations.tiles.size) return
  return (position, baseline, alternatives) => {
    // Draw independently of the RNG used for normal move choice.
    if (random() >= .2) return
    let highest = preferenceScore(position, baseline, decorations)
    let selected: Move | undefined
    for (const move of alternatives) {
      const score = preferenceScore(position, move, decorations)
      if (score > highest) {
        selected = move
        highest = score
      }
    }
    return selected
  }
}
