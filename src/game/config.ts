import type { Level, PieceType } from '../chess/engine'

export type ArmyType = Exclude<PieceType, 'k'>
export type Result = 'win' | 'loss' | 'draw'

export const CONFIG = {
  coins: 30,
  daily: 5,
  weekly: 20,
  sellRate: .5,
  plasticMalusPercent: 2,
  merchantPeriod: 4 * 60 * 60 * 1000,
  merchantOpenMinutes: [180, 220] as const,
  eloStart: 150,
  eloFloor: 100,
  placement: 10,
  historyLimit: 10,
}

export const TYPES = ['q', 'r', 'b', 'n', 'p'] as const
export const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }
export const LIMIT = { p: 8, n: 2, b: 2, r: 2, q: 1 }
export const BACK_RANK = 'rnbqkbnr'
export const FILES = 'abcdefgh'

export const SLOTS = [
  ['a1', 'r'], ['b1', 'n'], ['c1', 'b'], ['d1', 'q'], ['e1', 'k'], ['f1', 'b'], ['g1', 'n'], ['h1', 'r'],
  ['a2', 'p'], ['b2', 'p'], ['c2', 'p'], ['d2', 'p'], ['e2', 'p'], ['f2', 'p'], ['g2', 'p'], ['h2', 'p'],
] as const

export const NAMES = { p: 'Pion', n: 'Cavalier', b: 'Fou', r: 'Tour', q: 'Dame', k: 'Roi' }
export const PLURAL = { p: 'Pions', n: 'Cavaliers', b: 'Fous', r: 'Tours', q: 'Dames' }

export const VARIANTS = {
  plastique: { name: 'Plastique', material: 'en plastique', rarity: 'Économique', fixedCost: 2 },
  bois: { name: 'Bois standard', material: 'en bois', rarity: 'Commune', mult: 1 },
  noyer: { name: 'Noyer huilé', material: 'en noyer huilé', rarity: 'Peu commune', mult: 1.25 },
  marquete: { name: 'Bois marqueté', material: 'en bois marqueté', rarity: 'Peu commune', mult: 1.5 },
  rouille: { name: 'Fer rouillé', material: 'en fer rouillé', rarity: 'Peu commune', mult: 2 },
  verre: { name: 'Verre soufflé', material: 'en verre', rarity: 'Peu commune', mult: 2 },
  patine: { name: 'Fer patiné', material: 'en fer patiné', rarity: 'Rare', mult: 3 },
  irise: { name: 'Verre irisé', material: 'en verre irisé', rarity: 'Rare', mult: 3 },
  argent: { name: 'Argent ciselé', material: 'en argent', rarity: 'Rare', mult: 3 },
  or: { name: 'Or fin', material: 'en or', rarity: 'Légendaire', mult: 5 },
  diamant: { name: 'Diamant taillé', material: 'en diamant taillé', rarity: 'Mythique', mult: 8 },
  'diamant-poli': { name: 'Diamant poli', material: 'en diamant poli', rarity: 'Mythique', mult: 10 },
} as const

export type Variant = keyof typeof VARIANTS
export type StandardVariant = 'bois' | 'plastique'
const COLLECTION_RATES = {
  noyer: { p: 1, n: 2, b: 2, r: 4, q: 7, k: 0 },
  marquete: { p: 4, n: 3, b: 3, r: 3, q: 4, k: 0 },
  rouille: { p: 5, n: 9, b: 9, r: 7, q: 11, k: 0 },
  verre: { p: 2, n: 5, b: 5, r: 13, q: 24, k: 0 },
  patine: { p: 9, n: 16, b: 16, r: 12, q: 18, k: 0 },
  irise: { p: 3, n: 8, b: 8, r: 18, q: 32, k: 0 },
  argent: { p: 6, n: 12, b: 12, r: 20, q: 35, k: 0 },
  or: { p: 12, n: 25, b: 25, r: 40, q: 70, k: 0 },
  diamant: { p: 18, n: 38, b: 38, r: 60, q: 100, k: 0 },
  'diamant-poli': { p: 15, n: 30, b: 30, r: 50, q: 80, k: 0 },
}
export type Collection = keyof typeof COLLECTION_RATES
export type KingVariant = Collection

export const MIN_KING_PRICE = 250
const KING_FINISHES = {
  noyer: { price: MIN_KING_PRICE, prizes: [3, 5, 7, 9, 12] },
  marquete: { price: 290, prizes: [4, 6, 8, 11, 14] },
  rouille: { price: 340, prizes: [5, 7, 10, 13, 16] },
  verre: { price: 390, prizes: [6, 9, 12, 15, 19] },
  patine: { price: 450, prizes: [7, 10, 14, 18, 22] },
  irise: { price: 520, prizes: [8, 12, 16, 21, 25] },
  argent: { price: 600, prizes: [9, 13, 18, 23, 28] },
  or: { price: 720, prizes: [11, 16, 22, 28, 34] },
  diamant: { price: 900, prizes: [13, 19, 26, 33, 40] },
  'diamant-poli': { price: 1100, prizes: [15, 22, 30, 38, 46] },
} as const satisfies Record<KingVariant, { price: number; prizes: readonly [number, number, number, number, number] }>

export const kingPrizes = (variant: KingVariant) => KING_FINISHES[variant].prizes
export function kingPrize(variant: KingVariant, wins: number) {
  const prizes = kingPrizes(variant)
  return prizes[Math.min(wins, prizes.length - 1)]
}

// Cumulative probabilities for a collection draw, from 0 to 1.
const COLLECTION_DRAWS: readonly (readonly [Collection, number])[] = [
  ['noyer', .22], ['marquete', .37], ['rouille', .53], ['verre', .71],
  ['patine', .77], ['irise', .83], ['argent', .90], ['or', .98], ['diamant', .995],
]

export const isCollection = (variant: Variant): variant is Collection => Object.hasOwn(COLLECTION_RATES, variant)
export const collectionRate = (type: PieceType, variant: Variant) => isCollection(variant) ? COLLECTION_RATES[variant][type] : 0
export function cost(type: PieceType, variant: Variant) {
  if (type === 'k') return isCollection(variant) ? KING_FINISHES[variant].price : 0
  const finish = VARIANTS[variant]
  return 'fixedCost' in finish ? finish.fixedCost : Math.round(VALUE[type] * 3 * finish.mult)
}
export const resale = (type: PieceType, variant: Variant) => Math.floor(cost(type, variant) * CONFIG.sellRate)
export const setPrice = (variant: StandardVariant) => TYPES.reduce((total, type) => total + LIMIT[type] * cost(type, variant), 0)
export const bounty = (type: PieceType, variant: Variant) => type === 'k' ? 0 : Math.round(cost(type, variant) / 3)
export const plasticPercent = (count: number) => CONFIG.plasticMalusPercent * count

export function rollVariant(random: () => number): Collection {
  const roll = random()
  return COLLECTION_DRAWS.find(([, limit]) => roll < limit)?.[0] ?? 'diamant-poli'
}

export function matchBot(elo: number) {
  const level = Math.min(2000, Math.max(200, Math.round(elo / 50) * 50))
  return { name: 'Automate', elo: level, reward: Math.round(5 + level / 40), tier: level < 800 ? 0 : level < 1400 ? 1 : 2 }
}
export type Bot = ReturnType<typeof matchBot>

export function eloAfter(elo: number, bot: Bot, result: Result, games: number) {
  const expected = 1 / (1 + 10 ** ((bot.elo - elo) / 400))
  const placement = games < CONFIG.placement ? 2 : 1
  const factor = { win: 24, loss: 30, draw: 16 }[result] * placement
  const score = { win: 1, loss: 0, draw: .5 }[result]
  return Math.max(CONFIG.eloFloor, elo + Math.round(factor * (score - expected)))
}

export function botLevel(elo: number): Level {
  const t = Math.min(1, Math.max(0, (elo - 200) / 1800))
  return {
    depth: elo < 400 ? 1 : elo < 700 ? 2 : elo < 1100 ? 3 : elo < 1500 ? 4 : elo < 1800 ? 5 : 6,
    q: elo < 400 ? 0 : elo < 800 ? 2 : elo < 1300 ? 4 : 8,
    temp: Math.round(140 * .035 ** t) + 2,
    rate: Math.round(.32 * (1 - t) ** 1.6 * 1000) / 1000,
    margin: Math.round(480 - 420 * t),
    time: Math.round(300 + 1700 * t),
  }
}
