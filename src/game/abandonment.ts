import { ACTIVE_INCIDENT, FORFEIT_REASON } from './clandestine'
import { CONFIG } from './config'
import { captureValue, plasticLoss } from './economy'
import type { Game, History, Profile } from './model'

export const ABANDONMENT_REASON = 'Abandon'
export const SUSPENSION_MESSAGE = 'Suspension après abandon en cours.'

export function abandonmentStreak(history: History[], gameId?: string) {
  let count = 1
  let multiplier = 1
  for (const entry of history.slice(0, CONFIG.historyLimit)) {
    if (gameId !== undefined && entry.id === gameId) continue
    if (entry.kind === 'clandestineActive' && (entry.why === ACTIVE_INCIDENT || entry.why === FORFEIT_REASON)) continue
    if (entry.why !== ABANDONMENT_REASON || count === CONFIG.historyLimit) break
    count++
    multiplier *= count
  }
  return { count, multiplier, durationMs: multiplier * 60_000 }
}

export function previewAbandonment(save: Pick<Profile, 'coins' | 'history'>, game: Game) {
  const streak = abandonmentStreak(save.history, game.id)
  const reference = game.clandestine ? Math.ceil(game.clandestine.fees / 2) : game.bot.reward
  const penalty = reference * streak.multiplier
  const capGain = captureValue(game)
  const malusLoss = plasticLoss(capGain, game.plastic)
  const total = capGain - malusLoss - penalty - (game.tiles?.penalties ?? 0)
  return { ...streak, penalty, capGain, malusLoss, total, balance: save.coins + total }
}

export function remainingSuspension(profile: Pick<Profile, 'suspendedUntil'>, now: number) {
  return Math.max(0, (profile.suspendedUntil ?? 0) - now)
}
