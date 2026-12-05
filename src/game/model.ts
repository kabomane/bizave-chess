import type { Color, Move, PieceType, Position, Promotion } from '../chess/engine'
import type { BoardCollection, BoardTheme } from './boardThemes'
import type { MatchTiles, TileCollection, TilePlacement, TileResult } from './boardTiles'
import type { Bot, KingVariant, Result, Variant } from './config'
import type { Hourglass } from './hourglass'
import type { MarketState } from './marketplace'
import type { EquipmentCollection, IncrementInstance, MatchClocks, TimerInstance, TimerReceipt } from './timers'

export interface Piece {
  id: number
  type: PieceType
  variant: Variant
  status: 'reserve' | 'engaged' | 'listed'
  origin: 'départ' | 'achat' | 'marchand' | 'promotion' | 'marketplace' | 'victoire'
  at: number
  kingStreak?: number
}

export interface Marker {
  t: PieceType
  v: Variant
}
export interface Loss extends Marker {
  w: number
}
export type Lineup = Partial<Record<string, number | null>>
export type Preset = 'full' | 'safe' | 'valuable'

interface Promoted {
  promo: Promotion
  pawnId: number
  variant: Variant
}

export interface Game {
  id: string
  bot: Bot
  me: Color
  pos: Position
  ids: ({ id: number } | Promoted | null)[]
  fv: (Variant | null)[]
  special: boolean
  intro: boolean
  clocks: MatchClocks
  clandestine?: {
    seed: number
    fees: number
    hourglass: Hourglass
    botMove?: Pick<Move, 'from' | 'to' | 'promo'>
    inventory: Piece[]
    tiles: TileCollection
  }
  moves: string[]
  reps: Record<string, number>
  captures: Marker[]
  lost: Loss[]
  consumed: number
  transformedValue: number
  last: Pick<Move, 'from' | 'to' | 'flag'> | null
  startedAt: number
  engaged: number
  coll: number
  plastic: number
  boardTheme?: BoardTheme
  botBoardTheme?: BoardTheme
  botTiles?: TilePlacement
  tiles?: MatchTiles
  kingFinish?: { id: number; variant: KingVariant; streak: number }
}

export type Stats = Record<'games' | 'wins' | 'losses' | 'draws' | 'earned' | 'spent' | 'sold' | 'captures' | 'lost' | 'promos', number>

export interface History {
  id?: string
  date: number
  bot: string
  elo: number
  result: Result
  why: string
  net: number
  dElo: number
  kind?: 'clandestineActive'
}
export interface Summary extends History {
  id: string
  me: Color
  special: boolean
  moves: number
  notation: string[]
  eloBefore: number
  eloAfter: number
  capGain: number
  winGain: number
  clandestineFees?: number
  coll: number
  collGain: number
  malus: number
  malusLoss: number
  plastic: number
  penalty: number
  total: number
  replace: number
  tiles?: TileResult
  kingFinish?: { variant: KingVariant; streak: number; bonus: number; lostValue: number }
  wonKingFinish?: KingVariant
  timer?: TimerReceipt
  captures: Marker[]
  lost: Loss[]
  consumed: number
  gained: Marker[]
  reserveNow: number
}

export interface DailyReward {
  day: number
  streak: number
  amount: number
  claimed: boolean
}

export interface Profile {
  coins: number
  nextId: number
  lineup: Lineup | null
  kingFinishId?: number
  lastDaily?: string | null
  dailyReward?: DailyReward
  stats: Stats
  history: History[]
  suspendedUntil?: number
  lastSummary: Summary | null
  elo: number
  eloPeak: number
  clandestineEntry?: string
  activeRegistrationDay?: number
  seed: number
  merchantBought: { visit: number | null; idx: number[] }
  merchantSeenVisit?: number
  boardCollection: BoardCollection
  boardTiles: TileCollection
  timers: EquipmentCollection<TimerInstance>
  increments: EquipmentCollection<IncrementInstance>
  market: MarketState
}

export interface Save extends Profile {
  pieces: Piece[]
  game: Game | null
}

export interface Settings {
  theme: 'system' | 'light' | 'dark'
  sound: boolean
}
