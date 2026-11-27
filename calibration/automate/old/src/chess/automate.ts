import engine, { type Color, type Level, type Move, type MovePreference, type Position } from './engine'
import { captureSquare, castleRookMove } from './moveSquares'
import { botLevel, isCollection, type Variant } from '../game/config'
import type { TilePlacement } from '../game/boardTiles'

const ramp = (elo: number, start: number, end: number) => Math.min(1, Math.max(0, (elo - start) / (end - start)))
const depthRamps = [[200, 600], [525, 875], [900, 1300], [1250, 1750], [1600, 2000]]
const roundSample = (value: number, random: () => number) => Math.floor(value) + Number(random() < value % 1)

export function calibratedLevel(elo: number, random: () => number): Level {
  const depth = roundSample(1 + depthRamps.reduce((sum, [start, end]) => sum + ramp(elo, start, end), 0), random)
  const q = roundSample(2 * ramp(elo, 300, 550) + 2 * ramp(elo, 675, 1000) + 4 * ramp(elo, 1075, 1550), random)
  return { ...botLevel(elo), depth, q }
}

export const calibratedNodeBudget = (elo: number) => 2_000 + Math.max(0, Math.min(2000, elo) - 1000) * 10

export type Decorations = { finishes: Set<number>; tiles: Map<number, Color> }
export type AutomateTurn = { position: Position; elo: number; decorations: Decorations; seed: number }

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
