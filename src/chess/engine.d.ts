export type Color = 'w' | 'b'
export type PieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k'
export type Promotion = 'n' | 'b' | 'r' | 'q'

export interface Position {
  b: (string | null)[]
  turn: Color
  castle: Record<'K' | 'Q' | 'k' | 'q', boolean>
  ep: number
  half: number
  full: number
  kings: Record<Color, number>
  h1?: number
  h2?: number
}

export interface Move {
  from: number
  to: number
  piece: string
  captured: string | null
  promo: Promotion | null
  flag: '' | 'd' | 'e' | 'k' | 'q'
}

export interface Level {
  depth: number
  q: number
  temp: number
  rate: number
  margin: number
  time: number
  /** Profil humain : inattention, vision courte, poids des coups naturels. */
  human?: boolean
  miss?: number
  blind?: number
  natural?: number
}

export type MovePrior = (position: Position, move: Move) => number

export type MovePreference = (position: Position, baseline: Move, alternatives: Move[]) => Move | undefined

declare const engine: {
  fromFEN(fen: string): Position
  legal(position: Position): Move[]
  make(position: Position, move: Move): unknown
  unmake(position: Position, undo: unknown): void
  inCheck(position: Position): boolean
  key(position: Position): string
  insufficient(position: Position): boolean
  choose(position: Position, level: Level, options?: { random?: () => number; maxNodes?: number; prefer?: MovePreference; prior?: MovePrior }): {
    move: Move; nodes: number; best: number; depth: number; score?: number; scoreWithoutPreference?: number; moveWithoutPreference?: Move
  } | null
  confirmBookPreference(position: Position, original: Move, preferred: Move, maxNodes: number): boolean
  san(position: Position, move: Move, legalMoves: Move[]): string
  perft(position: Position, depth: number): number
  sqName(square: number): string
  parseSq(square: string): number
  isW(piece: string): boolean
  hash(position: Position): void
  evaluate(position: Position): number
}

export default engine
