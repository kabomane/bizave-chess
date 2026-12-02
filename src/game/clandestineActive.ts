import { CLANDESTINE_DAY, CLANDESTINE_TIERS, MAX_CLANDESTINE_GAP_MS, createClandestineMatch, drawClandestineGapMs,
  type ClandestineActiveMatch, type ClandestineMatch, type ClandestineSchedule } from './clandestine'
import { matchBot } from './config'
import { equippedKing, deployable, seededRandom } from './economy'
import { validLineup } from './match'
import type { Save } from './model'
import { otherSide } from './hourglass'

export const FORFEIT_REASON = 'Forfait · retard'
export const ACTIVE_INCIDENT = 'Annulation · incident technique'

export function activeBlock(save: Save, now: number, cooldown: number, passiveProtected: boolean) {
  if (save.clandestineEntry) return 'Une clandestine est déjà réservée.'
  if (passiveProtected) return 'Une clandestine passive est déjà révélée.'
  if (save.game) return 'Une partie est déjà en cours.'
  if (now < cooldown) return 'Le délai réglementaire est en cours.'
  if (save.activeRegistrationDay === Math.floor(now / CLANDESTINE_DAY)) return 'Participation quotidienne utilisée.'
  if (save.elo < 1000) return 'Débloqué à 1 000 Elo'
  const count = Object.keys(validLineup(save)).length
  if (deployable(save) !== 15 || count !== 15) return `Armée incomplète · ${count}/15`
}

export function activeOpponent(elo: number) {
  const tier = Math.min(CLANDESTINE_TIERS.length - 1, Math.max(0, Math.floor((elo - 1000) / 200)))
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
  !!match.fighter && match.phase === 'open' && now >= match.revealAt && now < match.betCloseAt

export const isProtectedPassive = (match: ClandestineMatch, now: number) =>
  !match.fighter && match.phase !== 'settled' && (match.phase !== 'hidden' || match.revealAt <= now)

export function applyActiveCooldown(schedule: ClandestineSchedule, match: ClandestineMatch, endedAt: number) {
  if (schedule.activeCooldownMatchId === match.id) return
  const gap = drawClandestineGapMs(seededRandom(match.timingSeed ^ 0x4ab639c1))
  schedule.activeCooldownUntil = Math.max(schedule.activeCooldownUntil ?? 0, endedAt + gap)
  schedule.activeCooldownMatchId = match.id
}

// Rehome only unrevealed games. Keep the existing slots whenever compatible.
export function replanHidden(records: ClandestineMatch[], active: ClandestineMatch, now: number, endedAt?: number, registered = false) {
  const changed: ClandestineMatch[] = []
  const removed: string[] = []
  const ordered = records.filter(match => !match.fighter && match.phase !== 'settled').sort((a, b) => a.startAt - b.startAt)
  const gap = MAX_CLANDESTINE_GAP_MS // Conservative for moved slots: all pre-existing 45–60-minute draws remain respected.
  let previous = -Infinity
  for (const [i, match] of ordered.entries()) {
    if (match.phase !== 'hidden' || (registered && match.revealAt <= now)) {
      previous = match.startAt
      continue
    }
    const lead = match.startAt - match.revealAt
    const revealFloor = Math.max(now, endedAt ?? (registered ? active.startAt : now))
    const minimum = Math.max(revealFloor + lead + 1, active.startAt + gap, (endedAt ?? 0) + gap)
    if (match.startAt <= active.startAt - gap && match.revealAt > revealFloor) {
      previous = match.startAt
      continue
    }
    if (match.startAt >= minimum && match.startAt >= previous) {
      previous = match.startAt
      continue
    }
    const next = ordered[i + 1]?.startAt ?? Infinity
    const candidate = Math.max(match.startAt + 1, minimum, previous + gap)
    const dayEnd = (Math.floor(match.startAt / CLANDESTINE_DAY) + 1) * CLANDESTINE_DAY
    if (candidate >= dayEnd || candidate + gap > next) {
      removed.push(match.id)
      continue
    }
    const shift = candidate - match.startAt
    match.startAt = candidate
    match.revealAt += shift
    match.betCloseAt += shift
    previous = candidate
    changed.push(match)
  }
  return { changed, removed }
}

export const activeOutcome = (side: 'w' | 'b', result: 'win' | 'loss' | 'draw') =>
  result === 'draw' ? 'draw' : result === 'win' ? side : otherSide(side)
