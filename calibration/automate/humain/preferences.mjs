import engine from './engine.js'

export function capturedSquare(move, side) {
  return move.flag === 'e' ? move.to + (side === 'w' ? -16 : 16) : move.to
}

export function moveDecorations(decorations, move, side) {
  const finishes = new Set(decorations.finishes)
  const tiles = new Map(decorations.tiles)
  if (move.captured) {
    const captured = capturedSquare(move, side)
    finishes.delete(captured)
    if (tiles.get(captured) !== side) tiles.delete(captured)
  }
  if (finishes.delete(move.from)) finishes.add(move.to)
  if (move.flag === 'k' && finishes.delete(move.to + 1)) finishes.add(move.to - 1)
  if (move.flag === 'q' && finishes.delete(move.to - 2)) finishes.add(move.to + 1)
  return { finishes, tiles }
}

function specialValue(decorations, square) {
  return Number(decorations.finishes.has(square)) + Number(decorations.tiles.has(square))
}

export function preferenceScore(position, move, decorations) {
  const side = position.turn
  const capture = move.captured ? specialValue(decorations, capturedSquare(move, side)) : 0
  const after = moveDecorations(decorations, move, side)
  const undo = engine.make(position, move)
  let exposure = 0
  try {
    for (const reply of engine.legal(position)) {
      if (!reply.captured) continue
      const details = specialValue(after, capturedSquare(reply, position.turn))
      // The opponent can take only one piece on the next turn.
      exposure = Math.max(exposure, details)
    }
  } finally { engine.unmake(position, undo) }
  return capture - exposure
}

export function decorationPreference(decorations, random) {
  if (!decorations?.finishes.size && !decorations?.tiles.size) return undefined
  return (position, baseline, alternatives) => {
    // Keep the original move on 80% of eligible calls, on a separate random stream.
    if (random() >= .2) return
    let highest = preferenceScore(position, baseline, decorations)
    let selected
    for (const move of alternatives) {
      const score = preferenceScore(position, move, decorations)
      if (score > highest) { selected = move; highest = score }
    }
    return selected
  }
}
