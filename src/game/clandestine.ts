import type { Color, Move } from '../chess/engine'
import type { BoardTheme } from './boardThemes'
import type { Lineup } from './model'
import { seededRandom } from './economy'

export const CLANDESTINE_DAY = 86_400_000
export const CLANDESTINE_NOTICE = 25 * 60_000
export const CLANDESTINE_BET_LEAD = 2 * 60_000
export const MAX_CLANDESTINE_GAP_MS = 60 * 60_000
export const CLANDESTINE_MIN_MOVE_MS = 500
export const FORFEIT_REASON = 'Forfait · retard'
export const ACTIVE_INCIDENT = 'Annulation · incident technique'
export const SPORT_VERSION = 3
export const isObsoleteSport = (version?: number) => (version ?? 0) < SPORT_VERSION
export const CLANDESTINE_TIERS = [[1000, 1199], [1200, 1399], [1400, 1599], [1600, 1799], [1800, 2000]] as const
export const TIER_NAMES = ['I', 'II', 'III', 'IV', 'V'] as const

type Camps<T> = Record<Color, T>
type BotBet = [ordinal: number, profile: number, side: Color, stake: number]
export type MarketTotals = Camps<bigint>
type PlayerBet = { side: Color; stake: number; requests: string[] }
type FrozenMarket = { totals: MarketTotals; botFees: bigint[]; playerFee: bigint }
export type SportOutcome = Color | 'draw'
export type TimedMove = [code: number, elapsed: number]
export type SportJob = { id: string; elo: Camps<number>; sportSeed: number; timingSeed: number; sportVersion: number; appearanceSeed?: number }
export type Timeline = { moves: TimedMove[]; outcome: SportOutcome; reason: string; elapsed: number }
export type ClandestineRecap = {
  side: Color; stake: number; gross: bigint; fee: bigint; net: bigint; delta: bigint;
  outcome: SportOutcome | 'void'; reason: string; refunded: boolean; settledAt: number
}
export type ActiveFighter = { side: Color; elo: number; lineup: Lineup; kingId?: number; theme: BoardTheme; checkInAt?: number }
type ClandestineMarketMatch = SportJob & {
  rulesVersion: 1; tier: number; revealAt: number; betCloseAt: number; startAt: number;
  appearanceSeed?: number;
  phase: 'hidden' | 'open' | 'locked' | 'live' | 'settled';
  botSeed: number; tieSeed: number; botCount: number; traffic: number;
  totals: MarketTotals; counts: Camps<number>; profiles: number[]; events: BotBet[];
  player?: PlayerBet; viewedDetails?: boolean; frozen?: FrozenMarket; pendingMoves?: TimedMove[]; timeline?: Timeline; failed?: boolean;
  result?: { outcome: SportOutcome | 'void'; reason: string }; recap?: ClandestineRecap;
}
export type ClandestinePassiveMatch = ClandestineMarketMatch & { kind?: 'passive'; fighter?: undefined }
export type ClandestineActiveMatch = ClandestineMarketMatch & { kind: 'active'; fighter: ActiveFighter }
export type ClandestineMatch = ClandestinePassiveMatch | ClandestineActiveMatch
export type ClandestineSchedule = { lastGeneratedDay: number; nextEligibleStartAt: number; observedAt: number; activeCooldownUntil?: number; activeCooldownMatchId?: string }
export type PublicClandestineMatch = {
  id: string; tier: number; startAt: number; betCloseAt: number;
  phase: 'open' | 'locked' | 'live' | 'settled'; totals: MarketTotals;
  liveUntil?: number; fighter?: Pick<ActiveFighter, 'side' | 'checkInAt' | 'lineup' | 'kingId'>; fees?: number;
  player?: Pick<PlayerBet, 'side' | 'stake'>; recap?: ClandestineRecap; result?: ClandestineMatch['result'];
}

function randomInt(random: () => number, min: number, max: number) {
  return min + Math.floor(random() * (max - min + 1))
}

function weightedIndex(random: () => number, weights: readonly number[]) {
  let roll = random() * 100
  return weights.findIndex(weight => (roll -= weight) < 0)
}

export const drawClandestineGapMs = (random: () => number) => 1000 * randomInt(random, 2700, 3600)

export function planClandestineDay(day: number, nextEligibleStartAt: number, random: () => number) {
  const start = day * CLANDESTINE_DAY / 1000
  const finish = start + CLANDESTINE_DAY / 1000
  const earliest = Math.max(start, Math.ceil(nextEligibleStartAt / 1000))
  const count = 3 + weightedIndex(random, [5, 10, 20, 30, 20, 10, 5])
  let minimum = 0
  const offsets = Array.from({ length: count }, (_, index) => index === 0 ? 0 : minimum += drawClandestineGapMs(random) / 1000)
  const margin = finish - 1 - earliest - minimum
  if (margin < 0) throw new Error('Journée clandestine impossible à planifier.')
  const slack = Array.from({ length: count }, () => randomInt(random, 0, margin)).sort((a, b) => a - b)
  const starts = offsets.map((offset, index) => (earliest + offset + slack[index]) * 1000)
  const next = starts[starts.length - 1] + drawClandestineGapMs(random)
  return { starts, nextEligibleStartAt: next >= finish * 1000 ? next : 0 }
}

export function createClandestineMatch(startAt: number, id: string, seeds: Uint32Array): ClandestinePassiveMatch {
  const [scheduleSeed, fightersSeed, appearanceSeed, trafficSeed, botSeed, sportSeed, timingSeed, tieSeed] = seeds
  const schedule = seededRandom(scheduleSeed)
  const fighters = seededRandom(fightersSeed)
  const traffic = seededRandom(trafficSeed)
  const tier = weightedIndex(fighters, [15, 20, 30, 20, 15])
  const [min, max] = CLANDESTINE_TIERS[tier]
  const [low, high] = [[10, 20], [21, 35], [36, 55], [56, 80], [81, 100]][weightedIndex(traffic, [15, 25, 30, 20, 10])]
  return {
    id, kind: 'passive', tier, appearanceSeed, elo: { w: randomInt(fighters, min, max), b: randomInt(fighters, min, max) },
    startAt, revealAt: startAt - 1000 * randomInt(schedule, 600, 1500), betCloseAt: startAt - CLANDESTINE_BET_LEAD,
    botSeed, tieSeed, sportSeed, timingSeed, sportVersion: SPORT_VERSION, rulesVersion: 1, phase: 'hidden',
    botCount: randomInt(traffic, low, high), traffic: randomInt(traffic, 0, 3),
    totals: { w: 0n, b: 0n }, counts: { w: 0, b: 0 }, profiles: [0, 0, 0, 0, 0, 0], events: [],
  }
}

// Calibrated for an economy where a starting wallet holds 30 tokens and a wooden set costs 117.
const botStakes = [[1, 5], [5, 10], [10, 18], [18, 30], [30, 50], [50, 85]] as const
const botWeights = [35, 25, 20, 12, 6, 2] as const

function botCalendar(match: ClandestineMatch) {
  const random = seededRandom(match.botSeed)
  const colours: Color[] = random() < .5 ? ['w', 'b'] : ['b', 'w']
  const centers = Array.from({ length: randomInt(random, 2, 4) }, () => random())
  const window = match.betCloseAt - match.revealAt
  return Array.from({ length: match.botCount }, (_, index) => {
    const seeded = index < 2
    const u = random()
    let time = 0
    if (!seeded) {
      switch (match.traffic) {
        case 0: time = u ** (2 / 3); break
        case 1: time = 1 - (1 - u) ** 2; break
        case 2: time = u ** .25; break
        default: {
          const center = centers[randomInt(random, 0, centers.length - 1)]
          const start = Math.max(0, center - .10)
          time = start + u * (Math.min(1, center + .10) - start)
        }
      }
    }
    const profile = seeded ? randomInt(random, 0, 2) : weightedIndex(random, botWeights)
    const [min, max] = botStakes[profile]
    return { at: match.revealAt + Math.floor(time * window), profile,
      side: seeded ? colours[index] : random() < .5 ? 'w' as const : 'b' as const,
      stake: min + Math.floor((max - min + 1) * random() ** 2), index }
  }).sort((a, b) => a.at - b.at || a.index - b.index)
}

export function advanceClandestineMarket(match: ClandestineMatch, now: number) {
  if (now < match.revealAt || match.frozen) return false
  let changed = match.phase === 'hidden'
  match.phase = 'open'
  const calendar = botCalendar(match)
  for (let ordinal = match.events.length; ordinal < calendar.length; ordinal++) {
    const { at, profile, side, stake } = calendar[ordinal]
    if (at > now) break
    match.events.push([ordinal, profile, side, stake])
    match.profiles[profile]++
    match.counts[side]++
    match.totals[side] += BigInt(stake)
    changed = true
  }
  if (now < match.betCloseAt) return changed

  const calcFee = feeCalculator(match.elo.w + match.elo.b, match.totals.w + match.totals.b)
  match.frozen = { totals: { ...match.totals }, botFees: match.events.map(([, , , stake]) => calcFee(stake)),
    playerFee: match.player ? calcFee(match.player.stake) : 0n }
  match.phase = 'locked'
  return true
}

function logRatio(numerator: bigint, denominator: bigint, scale: bigint) {
  // ln(n/d) = 2 * atanh((n-d)/(n+d)), evaluated on [1, 2] with fixed-point integers.
  const ratio = (numerator - denominator) * scale / (numerator + denominator)
  const squared = ratio * ratio / scale
  let power = ratio
  let sum = 0n
  for (let odd = 1n; power > 0n; odd += 2n) {
    sum += power / odd
    power = power * squared / scale
  }
  return 2n * sum
}

function feeBounds(eloSum: number, pool: bigint, digits: number) {
  const scale = 10n ** BigInt(digits)
  const denominator = 40_000n * scale
  const base = BigInt(2000 + 3 * eloSum) * scale
  if (pool === 0n) return { denominator, low: base, high: base }
  const numerator = pool + 10_000n
  let divisor = 10_000n
  let shifts = 0n
  while (2n * divisor <= numerator) { divisor *= 2n; shifts++ }
  const log = shifts * logRatio(2n, 1n, scale) + logRatio(numerator, divisor, scale)
  const low = base + 400n * log
  // Ratios are at most 1/3. This bounds truncation in each term and the geometric tail.
  const error = BigInt(32 * (digits + 1)) * (shifts + 1n)
  return { denominator, low, high: low + 400n * error }
}

export function feeCalculator(eloSum: number, pool: bigint) {
  let digits = 32
  let bounds = feeBounds(eloSum, pool, digits)
  return (stake: number) => {
    const amount = BigInt(stake)
    while (true) {
      const { denominator, low, high } = bounds
      const minimum = (amount * low + denominator - 1n) / denominator
      const maximum = (amount * high + denominator - 1n) / denominator
      if (minimum === maximum) return minimum
      digits *= 2
      bounds = feeBounds(eloSum, pool, digits)
    }
  }
}

export function settleClandestineMarket(match: ClandestineMatch, outcome: SportOutcome | 'void', reason: string, settledAt: number) {
  const market = match.frozen
  if (!market) throw new Error('Cagnotte clandestine non clôturée.')
  const player = match.player
  const noWinner = outcome !== 'draw' && outcome !== 'void' && market.totals[outcome] === 0n
  const refunded = outcome === 'void' || noWinner
  const rank = seededRandom(match.tieSeed)
  const positions = match.events.map(([, , side, stake], index) =>
    ({ side, stake: BigInt(stake), fee: market.botFees[index], tie: rank(), order: index, gross: 0n }))
  const human = player && { side: player.side, stake: BigInt(player.stake), fee: market.playerFee,
    tie: rank(), order: positions.length, gross: 0n }
  if (human) positions.push(human)
  const pool = market.totals.w + market.totals.b
  if (refunded || outcome === 'draw') {
    for (const position of positions) position.gross = position.stake
  } else {
    const winners = market.totals[outcome]
    const shares = positions.filter(position => position.side === outcome).map(position => {
      const numerator = position.stake * pool
      position.gross = numerator / winners
      return { position, remainder: numerator % winners }
    })
    const leftover = Number(pool - shares.reduce((total, share) => total + share.position.gross, 0n))
    shares.sort((a, b) => a.remainder === b.remainder
      ? a.position.tie - b.position.tie || a.position.order - b.position.order : a.remainder > b.remainder ? -1 : 1)
    for (const { position } of shares.slice(0, leftover)) position.gross++
  }
  let moneyIn = 0n
  let moneyOut = 0n
  let fees = 0n
  let totalNet = 0n
  for (const position of positions) {
    if (refunded) position.fee = 0n
    moneyIn += position.stake
    moneyOut += position.gross
    fees += position.fee
    totalNet += position.gross - position.stake - position.fee
  }
  if (moneyIn !== pool || moneyOut !== pool || totalNet !== -fees) throw new Error('Cagnotte clandestine incohérente.')
  if (!human || !player) return { fees, refunded }
  const { gross, fee } = human
  return { fees, refunded, recap: { side: player.side, stake: player.stake, gross, fee, net: gross - human.stake - fee,
    delta: gross - fee, outcome, reason, refunded, settledAt } satisfies ClandestineRecap }
}

export function settleClandestine(...args: Parameters<typeof settleClandestineMarket>) {
  return settleClandestineMarket(...args).recap
}

export function marketFees(match: ClandestineMatch) {
  const calc = !match.frozen && feeCalculator(match.elo.w + match.elo.b, match.totals.w + match.totals.b)
  const fees = match.frozen?.botFees ?? match.events.map(([, , , stake]) => calc ? calc(stake) : 0n)
  return safeFees(fees.reduce((total, fee) => total + fee, 0n))
}

export function safeFees(fees: bigint) {
  const amount = Number(fees)
  if (!Number.isSafeInteger(amount) || amount < 0) throw new Error('Frais clandestins hors capacité.')
  return amount
}

export function publicClandestineMatch(match: ClandestineMatch): PublicClandestineMatch | undefined {
  if (match.sportVersion !== SPORT_VERSION) return
  if (match.phase === 'hidden' || (match.phase === 'settled' && !hasClandestineAudience(match))) return undefined
  const { id, tier, startAt, betCloseAt, phase, totals, player, recap, result } = match
  return { id, tier, startAt, betCloseAt, phase, totals, player: player && { side: player.side, stake: player.stake }, recap, result,
    ...(match.fighter && { fighter: { side: match.fighter.side, checkInAt: match.fighter.checkInAt,
      lineup: match.fighter.lineup, kingId: match.fighter.kingId },
    fees: match.result?.outcome === 'void' ? 0 : marketFees(match) }),
    ...(phase === 'live' && !match.fighter && { liveUntil: clandestineLiveUntil(match) }) }
}

export function clandestineLiveUntil(match: ClandestineMatch) {
  if (match.failed) return match.startAt
  const elapsed = match.timeline?.elapsed ?? ((match.pendingMoves?.at(-1)?.[1] ?? 0) + CLANDESTINE_MIN_MOVE_MS)
  return match.startAt + elapsed
}

export function hasClandestineAudience(match: ClandestineMatch) {
  return !!(match.fighter || match.player || match.recap || match.viewedDetails)
}

export function releasedMoveCount(moves: TimedMove[], elapsed: number) {
  let lower = 0
  let upper = moves.length
  while (lower < upper) {
    const middle = (lower + upper) >>> 1
    if (moves[middle][1] <= elapsed) lower = middle + 1
    else upper = middle
  }
  return lower
}

const promotions = [null, 'q', 'r', 'b', 'n'] as const
export const encodeClandestineMove = (move: Pick<Move, 'from' | 'to' | 'promo'>) => (move.from * 128 + move.to) * 5 + promotions.indexOf(move.promo)
