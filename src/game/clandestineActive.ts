import { CLANDESTINE_DAY, CLANDESTINE_TIERS, MAX_CLANDESTINE_GAP_MS, createClandestineMatch, drawClandestineGapMs,
  type ClandestineActiveMatch, type ClandestineMatch, type ClandestineSchedule } from './clandestine'
import { remainingSuspension, SUSPENSION_MESSAGE } from './abandonment'
import { matchBot } from './config'
import { equippedKing, deployable, seededRandom } from './economy'
import { validLineup } from './match'
import type { Save } from './model'
import { otherSide } from './hourglass'

export { ACTIVE_INCIDENT, FORFEIT_REASON } from './clandestine'
export const ACTIVE_MIN_ELO = CLANDESTINE_TIERS[0][0]

export function activeBlock(save: Save, now: number, cooldown: number, passiveProtected: boolean) {
  if (remainingSuspension(save, now)) return SUSPENSION_MESSAGE
  if (save.clandestineEntry) return 'Une clandestine est déjà réservée.'
  if (passiveProtected) return 'Une clandestine passive est déjà révélée.'
  if (save.game) return 'Une partie est déjà en cours.'
  if (now < cooldown) return 'Le délai réglementaire est en cours.'
  if (save.activeRegistrationDay === Math.floor(now / CLANDESTINE_DAY)) return 'Participation quotidienne utilisée.'
  if (save.elo < ACTIVE_MIN_ELO) return 'Débloqué à 1 000 Elo'
  const count = Object.keys(validLineup(save)).length
  if (deployable(save) !== 15 || count !== 15) return `Armée incomplète · ${count}/15`
}

export function activeOpponent(elo: number) {
  const tier = Math.min(CLANDESTINE_TIERS.length - 1, Math.max(0, Math.floor((elo - ACTIVE_MIN_ELO) / 200)))
  const [min, max] = CLANDESTINE_TIERS[tier]
  const bot = matchBot(Math.min(Math.floor(max / 50) * 50, Math.max(min, matchBot(elo).elo)))
  return { tier, bot }
}

export function createActiveMatch(save: Save, id: string, now: number, minutes: number, seeds: Uint32Array) {
  const match = createClandestineMatch(now + minutes * 60_000, id, seeds)
  const { tier, bot } = activeOpponent(save.elo)
  const side = seededRandom(match.sportSeed)() < .5 ? 'w' : 'b'
  return {
    ...match, kind: 'active', phase: 'open', revealAt: now, tier,
    elo: { w: bot.elo, b: bot.elo, [side]: save.elo },
    fighter: { side, elo: save.elo, lineup: validLineup(save), kingId: equippedKing(save)?.id, theme: save.boardCollection.equipped },
  } satisfies ClandestineActiveMatch
}

export const canCheckIn = (match: ClandestineMatch, now: number) =>
  !!match.fighter && match.phase === 'locked' && now >= match.betCloseAt && now < match.startAt

export const isProtectedPassive = (match: ClandestineMatch, now: number) =>
  !match.fighter && match.phase !== 'settled' && (match.phase !== 'hidden' || match.revealAt <= now)

export function applyActiveCooldown(schedule: ClandestineSchedule, match: ClandestineMatch, endedAt: number) {
  if (schedule.activeCooldownMatchId === match.id) return
  const gap = drawClandestineGapMs(seededRandom(match.timingSeed ^ 0x4ab639c1))
  schedule.activeCooldownUntil = Math.max(schedule.activeCooldownUntil ?? 0, endedAt + gap)
  schedule.activeCooldownMatchId = match.id
}

export function replanHidden(records: ClandestineMatch[], active: ClandestineActiveMatch, now: number, blockedUntil = active.startAt) {
  const changed: ClandestineMatch[] = []
  const removed: string[] = []
  const gap = MAX_CLANDESTINE_GAP_MS // A new slot must accommodate any of the original 45–60-minute intervals.
  const occupied = [active.startAt]
  const displaced = []
  for (const match of records) {
    if (match.fighter) continue
    // On catch-up, a hidden record may have been due for revelation after the active game had already ended.
    if (match.phase === 'hidden' && match.revealAt > active.revealAt &&
        (match.revealAt < blockedUntil || Math.abs(match.startAt - active.startAt) < gap)) {
      displaced.push(match)
    } else {
      occupied.push(match.startAt)
    }
  }
  for (const match of displaced.sort((a, b) => a.startAt - b.startAt)) {
    const lead = match.startAt - match.revealAt
    let candidate = Math.max(match.startAt, Math.max(now + 1, blockedUntil) + lead)
    for (const startAt of occupied.sort((a, b) => a - b)) {
      if (startAt >= candidate + gap) break
      candidate = Math.max(candidate, startAt + gap)
    }
    const dayEnd = (Math.floor(match.startAt / CLANDESTINE_DAY) + 1) * CLANDESTINE_DAY
    if (candidate >= dayEnd) {
      removed.push(match.id)
      continue
    }
    const shift = candidate - match.startAt
    match.startAt = candidate
    match.revealAt += shift
    match.betCloseAt += shift
    occupied.push(candidate)
    changed.push(match)
  }
  return { changed, removed }
}

export const activeOutcome = (side: 'w' | 'b', result: 'win' | 'loss' | 'draw') =>
  result === 'draw' ? 'draw' : result === 'win' ? side : otherSide(side)
