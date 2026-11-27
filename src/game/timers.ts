import type { Color } from '../chess/engine'
import type { Result } from './config'
import type { Profile } from './model'

export const EQUIPMENT_USES = 50
export const TIMEOUT_REASON = 'Temps écoulé'

export const TIMER_CATALOG = [
  { type: 'timer-20', durationMs: 1_200_000, price: 750, bonusPercent: 75 },
  { type: 'timer-15', durationMs: 900_000, price: 900, bonusPercent: 90 },
  { type: 'timer-10', durationMs: 600_000, price: 1_250, bonusPercent: 125 },
  { type: 'timer-5', durationMs: 300_000, price: 1_800, bonusPercent: 180 },
  { type: 'timer-3', durationMs: 180_000, price: 2_500, bonusPercent: 250 },
  { type: 'timer-1', durationMs: 60_000, price: 4_000, bonusPercent: 400 },
] as const

export const INCREMENT_CATALOG = [
  { type: 'increment-1', incrementMs: 1_000, price: 100 },
  { type: 'increment-2', incrementMs: 2_000, price: 125 },
  { type: 'increment-3', incrementMs: 3_000, price: 150 },
  { type: 'increment-5', incrementMs: 5_000, price: 200 },
  { type: 'increment-10', incrementMs: 10_000, price: 275 },
  { type: 'increment-15', incrementMs: 15_000, price: 350 },
] as const

export type TimerType = typeof TIMER_CATALOG[number]['type']
export type IncrementType = typeof INCREMENT_CATALOG[number]['type']

interface EquipmentInstance {
  id: number
  purchasedAt: number
  purchasePrice: number
  remainingUses: number
}

export interface TimerInstance extends EquipmentInstance {
  type: TimerType
  durationMs: number
  bonusPercent: number
  bonusCurveVersion: 1
}

export interface IncrementInstance extends EquipmentInstance {
  type: IncrementType
  incrementMs: number
}

export interface EquipmentCollection<T> {
  owned: T[]
  equippedId?: number
}

type TimeEquipment = Pick<Profile, 'timers' | 'increments'>
type MatchEquipment<T extends EquipmentInstance> = Omit<T, 'id' | 'purchasedAt' | 'remainingUses'> & {
  instanceId: number
  remainingUsesAfterStart: number
}

export type MatchIncrement = MatchEquipment<IncrementInstance>
export type MatchTimer = MatchEquipment<Omit<TimerInstance, 'bonusCurveVersion'>> & {
  effectiveBonusPercent: number
  increment: MatchIncrement | null
  remainingMs: number
  runningSince: number | null
}
export type MatchClocks = Record<Color, MatchTimer | null>

interface UsageReceipt {
  instanceId: number
  remainingUses: number
  destroyed: boolean
  usageCost: number
}

export interface TimerReceipt extends UsageReceipt {
  type: TimerType
  durationMs: number
  bonusPercent: number
  effectiveBonusPercent: number
  bonus: number
  expired: boolean
  increment?: UsageReceipt & { type: IncrementType; incrementMs: number }
}

export const emptyEquipment = <T>(): EquipmentCollection<T> => ({ owned: [] })
export const emptyClocks = (): MatchClocks => ({ w: null, b: null })

export function normalizeClocks(clocks?: MatchClocks): MatchClocks {
  function normalize(timer?: MatchTimer | null) {
    return timer && { ...timer, increment: timer.increment ?? null, effectiveBonusPercent: timer.effectiveBonusPercent ?? timer.bonusPercent }
  }
  return { w: normalize(clocks?.w) ?? null, b: normalize(clocks?.b) ?? null }
}

export function equipped<T extends EquipmentInstance>(collection?: EquipmentCollection<T>) {
  return collection?.owned.find(item => item.id === collection.equippedId && item.remainingUses > 0)
}

export function equipTimeEquipment(equipment: TimeEquipment, kind: 'timers' | 'increments', id: number | null) {
  const collection = equipment[kind]
  if (id === null) {
    delete collection.equippedId
    if (kind === 'timers') delete equipment.increments.equippedId
    return true
  }
  if (kind === 'increments' && !equipped(equipment.timers)) return false
  if (!collection.owned.some(item => item.id === id && item.remainingUses > 0)) return false
  collection.equippedId = id
  return true
}

// Keep the curve separate from the catalogue so a future revision preserves existing purchases.
const bonusCurves = {
  1: [[60, 400], [180, 250], [300, 180], [600, 125], [900, 90], [1200, 75], [1800, 50]],
} as const

export function effectiveBonus(timer: Pick<TimerInstance, 'durationMs' | 'bonusPercent' | 'bonusCurveVersion'>, incrementMs = 0) {
  if (!incrementMs) return timer.bonusPercent
  const seconds = (timer.durationMs + 40 * incrementMs) / 1000
  const curve = bonusCurves[timer.bonusCurveVersion ?? 1]
  const upper = curve.findIndex(([duration]) => seconds <= duration)
  if (upper < 1) {
    if (seconds === curve[0][0]) return curve[0][1]
    throw new RangeError('Cadence hors du barème du chronomètre.')
  }
  const [start, bonus] = curve[upper - 1]
  const [end, nextBonus] = curve[upper]
  return Math.round(bonus + (nextBonus - bonus) * (seconds - start) / (end - start))
}

export function engageTimer(equipment: TimeEquipment): MatchTimer | null {
  const timer = equipped(equipment.timers)
  if (!timer) return null
  const increment = equipped(equipment.increments)
  const effectiveBonusPercent = effectiveBonus(timer, increment?.incrementMs)
  return {
    instanceId: timer.id, type: timer.type, durationMs: timer.durationMs, purchasePrice: timer.purchasePrice,
    bonusPercent: timer.bonusPercent, effectiveBonusPercent, remainingUsesAfterStart: --timer.remainingUses,
    remainingMs: timer.durationMs, runningSince: null,
    increment: increment ? {
      instanceId: increment.id, type: increment.type, incrementMs: increment.incrementMs,
      purchasePrice: increment.purchasePrice, remainingUsesAfterStart: --increment.remainingUses,
    } : null,
  }
}

export function timeLeft(timer: MatchTimer, now: number) {
  const elapsed = timer.runningSince === null ? 0 : Math.max(0, now - timer.runningSince)
  return Math.max(0, timer.remainingMs - elapsed)
}

export function clockDeadline(timer: MatchTimer | null) {
  return timer && timer.runningSince !== null ? timer.runningSince + timer.remainingMs : null
}

export function timedOutSide(clocks: MatchClocks, turn: Color, now: number): Color | null {
  const timer = clocks[turn]
  return timer && timer.runningSince !== null && timeLeft(timer, now) === 0 ? turn : null
}

export function startClock(clocks: MatchClocks, turn: Color, now: number) {
  const timer = clocks[turn]
  if (timer && timer.runningSince === null && timer.remainingMs > 0) timer.runningSince = now
}

export function completeClockTurn(clocks: MatchClocks, side: Color, now: number) {
  const timer = clocks[side]
  if (!timer || timer.runningSince === null) return
  const remaining = timeLeft(timer, now)
  timer.remainingMs = remaining > 0 ? remaining + (timer.increment?.incrementMs ?? 0) : 0
  timer.runningSince = null
}

export function stopClocks(clocks: MatchClocks, now: number) {
  for (const timer of Object.values(clocks)) {
    if (!timer) continue
    timer.remainingMs = timeLeft(timer, now)
    timer.runningSince = null
  }
}

function settleEquipment<T extends EquipmentInstance>(collection: EquipmentCollection<T>, used: MatchEquipment<EquipmentInstance>): UsageReceipt {
  const remainingUses = used.remainingUsesAfterStart
  const destroyed = remainingUses === 0
  if (destroyed) {
    collection.owned = collection.owned.filter(item => item.id !== used.instanceId)
    if (collection.equippedId === used.instanceId) delete collection.equippedId
  }
  return { instanceId: used.instanceId, remainingUses, destroyed, usageCost: used.purchasePrice / EQUIPMENT_USES }
}

export function settleTimer(equipment: TimeEquipment, timer: MatchTimer, result: Result, basis: number, expired: boolean): TimerReceipt {
  const chrono = settleEquipment(equipment.timers, timer)
  const increment = timer.increment
  const incrementReceipt = increment ? {
    ...settleEquipment(equipment.increments, increment), type: increment.type, incrementMs: increment.incrementMs,
  } : undefined
  if (chrono.destroyed && !equipped(equipment.timers)) delete equipment.increments.equippedId
  return {
    ...chrono, type: timer.type, durationMs: timer.durationMs, bonusPercent: timer.bonusPercent,
    effectiveBonusPercent: timer.effectiveBonusPercent, expired,
    bonus: result === 'win' ? Math.round(Math.max(0, basis) * timer.effectiveBonusPercent / 100) : 0,
    increment: incrementReceipt,
  }
}
