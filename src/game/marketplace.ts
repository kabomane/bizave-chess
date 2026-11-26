import type { PieceType } from '../chess/engine'
import { cost, MIN_KING_PRICE, rollVariant, TYPES, type Variant } from './config'
import { seededRandom } from './economy'
import type { Profile } from './model'

const MINUTE = 60_000
const PUBLICATION_INTERVAL = 25 * MINUTE
const OFFER_LIFETIME = 12 * 60 * MINUTE
const TRADERS = ['La Relieuse', 'Le Graveur', 'L’Imprimeuse', 'Le Colporteur']

type SaleSchedule = { attempt: number; checkAt: number }
type SaleResult = { soldAt: number } | { schedule: SaleSchedule }

export interface PlayerListing {
  id: string
  pieceId: number
  price: number
  schedule: SaleSchedule
}

export interface MarketState {
  listings: PlayerListing[]
  purchasedSlots: number[]
}

interface NpcOffer {
  slot: number
  trader: string
  type: PieceType
  variant: Variant
  price: number
}

export const freshMarket = (): MarketState => ({ listings: [], purchasedSlots: [] })
export const validAskingPrice = (price: number, type: PieceType) => Number.isSafeInteger(price) && price >= (type === 'k' ? MIN_KING_PRICE : 0)

function attemptRandom(seed: number, attempt: number) {
  return seededRandom(seed ^ Math.imul(attempt + 1, 0x5bd1e995))
}

function scheduleAttempt(seed: number, attempt: number, from: number): SaleSchedule {
  const random = attemptRandom(seed, attempt)
  // A broad delay with more short waits, independent of the asking price.
  const minutes = 5 + Math.floor(116 * random() ** 1.7)
  return { attempt, checkAt: from + minutes * MINUTE }
}

export function makeListing(id: string, pieceId: number, price: number, now: number): PlayerListing {
  return { id, pieceId, price, schedule: scheduleAttempt(listingSeed(id), 0, now) }
}

function listingSeed(id: string) {
  return Number.parseInt(id.slice(0, 8), 16)
}

function evaluateSale(seed: number, price: number, value: number, initial: SaleSchedule, now: number): SaleResult {
  const chance = 1 / (1 + 2 * (price / value) ** 2)
  let schedule = initial
  while (schedule.checkAt <= now) {
    const random = attemptRandom(seed, schedule.attempt)
    random() // First draw determines this attempt's cooldown.
    if (random() < chance) return { soldAt: schedule.checkAt }
    schedule = scheduleAttempt(seed, schedule.attempt + 1, schedule.checkAt)
  }
  return { schedule }
}

export function progressListing(listing: PlayerListing, value: number, now: number) {
  return evaluateSale(listingSeed(listing.id), listing.price, value, listing.schedule, now)
}

export const offerExpiresAt = (slot: number) => slot * PUBLICATION_INTERVAL + OFFER_LIFETIME

export function marketHasUpdates(market: MarketState, now: number) {
  return market.listings.some(listing => listing.schedule.checkAt <= now) ||
    market.purchasedSlots.some(slot => offerExpiresAt(slot) <= now)
}

export function availableNpcOffer(profile: Profile, slot: number, now: number): NpcOffer | undefined {
  const publishedAt = slot * PUBLICATION_INTERVAL
  if (!Number.isSafeInteger(slot) || publishedAt > now || offerExpiresAt(slot) <= now || profile.market.purchasedSlots.includes(slot)) return
  const seed = profile.seed ^ Math.imul(slot, 0x27d4eb2d)
  const random = seededRandom(seed)
  const royal = seededRandom(seed ^ 0x526f7961)
  const type = royal() < .003 ? 'k' : TYPES[Math.floor(random() * TYPES.length)]
  const material = random()
  const variant = type === 'k' ? rollVariant(royal) : material < .14 ? 'plastique' : material < .50 ? 'bois' : rollVariant(random)
  const value = cost(type, variant)
  const price = Math.max(type === 'k' ? MIN_KING_PRICE : 1, Math.ceil(value * (type === 'k' ? .85 + royal() * .35 : .55 + random() * 1.05)))
  const trader = TRADERS[Math.floor(random() * TRADERS.length)]
  const saleSeed = seed ^ 0x9e3779b9
  const sale = evaluateSale(saleSeed, price, value, scheduleAttempt(saleSeed, 0, publishedAt), now)
  if ('soldAt' in sale) return
  return { slot, type, variant, price, trader }
}

export function npcMarketplace(profile: Profile, now: number) {
  const latest = Math.floor(now / PUBLICATION_INTERVAL)
  const oldest = Math.floor((now - OFFER_LIFETIME) / PUBLICATION_INTERVAL) + 1
  const offers: NpcOffer[] = []
  for (let slot = latest; slot >= oldest; slot--) {
    const offer = availableNpcOffer(profile, slot, now)
    if (offer) offers.push(offer)
  }
  return offers
}
