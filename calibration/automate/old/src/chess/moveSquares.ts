import type { Color, Move } from './engine'

type MoveSquares = Pick<Move, 'from' | 'to' | 'flag'>

export function castleRookMove(move: MoveSquares) {
  if (move.flag === 'k') return { from: move.to + 1, to: move.to - 1 }
  if (move.flag === 'q') return { from: move.to - 2, to: move.to + 1 }
}

export function captureSquare(move: MoveSquares, color: Color) {
  return move.flag === 'e' ? move.to + (color === 'w' ? -16 : 16) : move.to
}

export function moveMarker<T>(markers: (T | null)[], move: MoveSquares, marker: T | null) {
  markers[move.from] = null
  markers[move.to] = marker
  const rook = castleRookMove(move)
  if (rook) {
    markers[rook.to] = markers[rook.from]
    markers[rook.from] = null
  }
}
