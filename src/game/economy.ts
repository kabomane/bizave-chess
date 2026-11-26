import type { PieceType } from '../chess/engine'
import { bounty, CONFIG, cost, isCollection, LIMIT, plasticPercent, rollVariant, TYPES, type ArmyType, type KingVariant, type Variant } from './config'
import type { Game, Piece, Profile, Save } from './model'

export const reserve = (save: Save, type?: ArmyType) =>
  save.pieces.filter((piece): piece is Piece & { type: ArmyType } => piece.status === 'reserve' && piece.type !== 'k' && (!type || piece.type === type))

export const kingFinishes = (save: Save) => save.pieces.filter((piece): piece is Piece & { type: 'k'; variant: KingVariant } =>
  piece.type === 'k' && piece.status === 'reserve' && isCollection(piece.variant))
export const equippedKing = (save: Save) => kingFinishes(save).find(piece => piece.id === save.kingFinishId)

export const deployable = (save: Save) => TYPES.reduce((count, type) => count + Math.min(LIMIT[type], reserve(save, type).length), 0)
export const inventoryValue = (pieces: Piece[]) => pieces.reduce((total, piece) => total + cost(piece.type, piece.variant), 0)
export const captureValue = (game: Game) => game.captures.reduce((total, piece) => total + bounty(piece.t, piece.v), 0)
export const plasticLoss = (base: number, count: number) => Math.ceil(base * plasticPercent(count) / 100)

export function newPiece(save: Save, type: PieceType, origin: Piece['origin'], variant: Piece['variant'], now: number) {
  if (type === 'k' && !isCollection(variant)) throw new Error('Finition du roi invalide.')
  const piece: Piece = { id: save.nextId++, type, variant, status: 'reserve', origin, at: now }
  save.pieces.push(piece)
  return piece
}

const dayKey = (date: Date) => [date.getFullYear(), date.getMonth() + 1, date.getDate()].join('-')

export function bonuses(profile: Profile, now: number) {
  const date = new Date(now)
  const today = dayKey(date)
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7))
  const monday = dayKey(date)
  const daily = today !== profile.lastDaily
  const weekly = monday !== profile.lastWeekly
  return { today, monday, daily, weekly, amount: (daily ? CONFIG.daily : 0) + (weekly ? CONFIG.weekly : 0) }
}

export function seededRandom(seed: number) {
  return () => {
    seed = (seed + 0x6D2B79F5) >>> 0
    let value = Math.imul(seed ^ (seed >>> 15), seed | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

export function merchant(profile: Profile, now: number) {
  const visit = Math.floor(now / CONFIG.merchantPeriod)
  const returnsAt = (visit + 1) * CONFIG.merchantPeriod
  const [earliest, latest] = CONFIG.merchantOpenMinutes
  const hoursRandom = seededRandom(profile.seed ^ (visit * 1597334677) ^ 0x4d657263)
  const closesAt = visit * CONFIG.merchantPeriod + (earliest + Math.floor(hoursRandom() * (latest - earliest + 1))) * 60_000
  const open = now < closesAt
  const random = seededRandom(profile.seed ^ (visit * 2654435761))
  const pool: ArmyType[] = [...TYPES]
  const offers: { index: number; type: PieceType; variant: Variant; star: boolean; price: number }[] = Array.from({ length: 4 }, (_, index) => {
    const [type] = pool.splice(Math.floor(random() * pool.length), 1)
    const star = index === 0
    const variant = star ? (random() < .3 ? 'or' : 'argent') : rollVariant(random)
    return { index, type, variant, star, price: cost(type, variant) }
  })
  const royal = seededRandom(profile.seed ^ Math.imul(visit, 0x45d9f3b) ^ 0x4b696e67)
  if (royal() < .05) {
    const variant = rollVariant(royal)
    offers.push({ index: offers.length, type: 'k', variant, star: true, price: cost('k', variant) })
  }
  const bought = profile.merchantBought.visit === visit ? profile.merchantBought.idx : []
  return { visit, open, offers: open ? offers : [], bought, left: open ? offers.length - bought.length : 0,
    remaining: (open ? closesAt : returnsAt) - now }
}
