import type { Color } from '../chess/engine'

export const TILE_MATERIALS = {
  wood: { name: 'Bois', price: 1_000, light: 'Érable clair', dark: 'Noyer sombre' },
  stone: { name: 'Pierre', price: 2_000, light: 'Calcaire', dark: 'Basalte' },
  marble: { name: 'Marbre', price: 4_000, light: 'Carrare', dark: 'Marquina' },
  gold: { name: 'Or', price: 6_000, light: 'Or blanc', dark: 'Or noir' },
  crystal: { name: 'Cristal', price: 10_000, light: 'Cristal transparent', dark: 'Cristal fumé' },
  diamond: { name: 'Diamant', price: 16_000, light: 'Diamant blanc', dark: 'Diamant noir' },
} as const

export const TILE_FINISHES = {
  classic: { name: 'Classique', multiplier: 1, bonus: 10, penalty: 5 },
  polished: { name: 'Polie', multiplier: 1.5, bonus: 15, penalty: 15 },
  ornate: { name: 'Ornementée', multiplier: 2, bonus: 20, penalty: 30 },
} as const

export const TILE_TONES = ['light', 'dark'] as const
export type TileTone = typeof TILE_TONES[number]
export type TileMaterial = keyof typeof TILE_MATERIALS
export type TileFinish = keyof typeof TILE_FINISHES
export type TileId = `${TileMaterial}-${TileFinish}-${TileTone}`
export const TILE_TONE_NAMES: Record<TileTone, string> = { light: 'Claire', dark: 'Foncée' }

export const tileMaterials = Object.keys(TILE_MATERIALS) as TileMaterial[]
export const tileFinishes = Object.keys(TILE_FINISHES) as TileFinish[]

function makeTile(material: TileMaterial, finish: TileFinish, tone: TileTone) {
  const price = TILE_MATERIALS[material].price * TILE_FINISHES[finish].multiplier
  const id: TileId = `${material}-${finish}-${tone}`
  return {
    id, material, finish, tone, name: TILE_MATERIALS[material][tone], price,
    bonus: price * TILE_FINISHES[finish].bonus / 100,
    penalty: price * TILE_FINISHES[finish].penalty / 100,
  }
}

export type Tile = ReturnType<typeof makeTile>
export const TILE_CATALOG = Object.fromEntries(tileMaterials.flatMap(material => tileFinishes.flatMap(finish =>
  TILE_TONES.map(tone => {
    const tile = makeTile(material, finish, tone)
    return [tile.id, tile]
  })))) as Record<TileId, Tile>

export type TilePlacement = Partial<Record<number, TileId>>
export type TileCollection = { owned: Partial<Record<TileId, number>>; equipped: TilePlacement }
export type TileResult = { bonuses: number; penalties: number; destroyed: number; lostValue: number }
export type MatchTiles = TileResult & { board: TilePlacement }

const HALF_BOARD_SQUARES = 32
const BOT_TILE_CHANCE = .20
const BOT_TILE_SLOT_CHANCE = .05
const tileIdsByTone: Record<TileTone, TileId[]> = { light: [], dark: [] }
for (const tile of Object.values(TILE_CATALOG)) tileIdsByTone[tile.tone].push(tile.id)

export const emptyTileCollection = (): TileCollection => ({ owned: {}, equipped: {} })
export const createMatchTiles = (board: TilePlacement = {}): MatchTiles => ({
  board, bonuses: 0, penalties: 0, lostValue: 0, destroyed: 0,
})

export function tileTone(slot: number): TileTone {
  return (Math.floor(slot / 8) + (slot % 8)) % 2 ? 'light' : 'dark'
}

export function availableTileCounts(collection: TileCollection) {
  const counts = { ...collection.owned }
  for (const id of Object.values(collection.equipped)) {
    if (id !== undefined) counts[id] = (counts[id] ?? 0) - 1
  }
  return counts
}

export function equipTile(collection: TileCollection, slot: number, id: TileId | null) {
  if (!Number.isInteger(slot) || slot < 0 || slot >= HALF_BOARD_SQUARES) return false
  const current = collection.equipped[slot]
  if (id === null) {
    if (!current) return false
    delete collection.equipped[slot]
    return true
  }
  if (!Object.hasOwn(TILE_CATALOG, id) || TILE_CATALOG[id].tone !== tileTone(slot) ||
    current === id || (availableTileCounts(collection)[id] ?? 0) < 1) return false
  collection.equipped[slot] = id
  return true
}

function tileSquare(slot: number, color: Color) {
  const square = Math.floor(slot / 8) * 16 + slot % 8
  return color === 'w' ? square : 119 - square
}

export function rollBotTiles(color: Color, random: () => number): TilePlacement | undefined {
  if (random() >= BOT_TILE_CHANCE) return
  const board: TilePlacement = {}
  for (let slot = 0; slot < HALF_BOARD_SQUARES; slot++) {
    if (random() >= BOT_TILE_SLOT_CHANCE) continue
    const choices = tileIdsByTone[tileTone(slot)]
    board[tileSquare(slot, color)] = choices[Math.floor(random() * choices.length)]
  }
  if (Object.keys(board).length) return board
}

export function matchTiles(collection: TileCollection, color: Color): MatchTiles | undefined {
  const board: TilePlacement = {}
  for (const [slot, id] of Object.entries(collection.equipped)) {
    if (id) board[tileSquare(Number(slot), color)] = id
  }
  if (!Object.keys(board).length) return
  return createMatchTiles(board)
}

export function applyTileCapture(collection: TileCollection, tiles: MatchTiles, color: Color, square: number, mine: boolean) {
  const id = tiles.board[square]
  if (!id) return
  const tile = TILE_CATALOG[id]
  if (mine) {
    tiles.bonuses += tile.bonus
    return
  }

  delete tiles.board[square]
  const relative = color === 'w' ? square : 119 - square
  delete collection.equipped[Math.floor(relative / 16) * 8 + relative % 16]
  const count = collection.owned[id] ?? 0
  if (count > 1) collection.owned[id] = count - 1
  else delete collection.owned[id]
  tiles.penalties += tile.penalty
  tiles.lostValue += tile.price
  tiles.destroyed++
}
