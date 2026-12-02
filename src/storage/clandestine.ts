import type Dexie from 'dexie'
import type { Table } from 'dexie'
import type { Color } from '../chess/engine'
import type { SportMessage, SportResponse } from '../chess/clandestine.worker'
import {
  advanceClandestineMarket, CLANDESTINE_DAY, CLANDESTINE_NOTICE, MAX_CLANDESTINE_GAP_MS, clandestineLiveUntil, createClandestineMatch, SPORT_VERSION,
  hasClandestineAudience, isObsoleteSport, planClandestineDay, publicClandestineMatch, releasedMoveCount, settleClandestine,
  type ClandestineMatch, type ClandestineSchedule, type SportJob, type TimedMove,
} from '../game/clandestine'
import { applyActiveCooldown, replanHidden } from '../game/clandestineActive'
import { clandestinePosition, sportAppearanceSeed } from '../game/clandestineSport'
import { seededRandom } from '../game/economy'
import type { Profile } from '../game/model'

type BetCommand = { name: 'clandestineBet'; id: string; side: Color; stake: number; request: string }
type ViewerCommand = { name: 'clandestineWatch' | 'clandestineAcknowledge'; id: string }
export type ClandestineCommand = BetCommand | ViewerCommand
  | { name: 'clandestineActiveRegister'; id: string; minutes: number }
  | { name: 'clandestineActiveCheckIn'; id: string }

// With 96 possible pawn moves and 30 captures, the draw policy bounds the gap between zeroing moves.
const MAX_SPORT_DURATION = (96 + 30 + 1) * 100 * 9500

function runSport(job: SportJob, onProgress: (moves: TimedMove[]) => void): Promise<SportResponse> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('../chess/clandestine.worker.ts', import.meta.url), { type: 'module' })
    let timer: ReturnType<typeof setTimeout>
    const stop = () => { clearTimeout(timer); worker.terminate() }
    const fail = (message: string) => { stop(); reject(new Error(message)) }
    function watchProgress() {
      clearTimeout(timer)
      timer = setTimeout(() => fail('Le calcul clandestin ne progresse plus.'), 45_000)
    }
    worker.onmessage = ({ data }: MessageEvent<SportMessage>) => {
      if ('progress' in data) {
        watchProgress()
        onProgress(data.progress)
      } else if ('failed' in data) fail('Le calcul clandestin a échoué.')
      else { stop(); resolve(data) }
    }
    worker.onerror = event => { event.preventDefault(); fail(event.message) }
    worker.onmessageerror = () => fail('Trajectoire clandestine illisible.')
    watchProgress()
    try { worker.postMessage(job) } catch (error) { stop(); reject(error) }
  })
}

export function createClandestineStorage(db: Dexie, matches: Table<ClandestineMatch, string>,
  scheduler: Table<ClandestineSchedule, string>, profiles: Table<Profile, string>, key: string) {
  const tables = [matches, scheduler]
  const preparations = new Map<string, Promise<void>>()
  const progressListeners = new Map<string, Set<() => void>>()
  let background: Promise<void> | undefined
  let syncing: Promise<void> | undefined
  let lastObserved = 0

  function logicalTime(observedAt: number, now: number) {
    lastObserved = Math.max(lastObserved, observedAt, now)
    return lastObserved
  }

  async function advance(wallet: Pick<Profile, 'coins'>, now: number, beforeWalletOperation: boolean) {
    const storedSchedule = await scheduler.get(key)
    const time = logicalTime(storedSchedule?.observedAt ?? 0, now)
    const saved = storedSchedule ?? { lastGeneratedDay: Math.floor(time / CLANDESTINE_DAY) - 1, nextEligibleStartAt: 0, observedAt: time }
    const schedule: ClandestineSchedule = { ...saved }
    const horizon = Math.floor((time + CLANDESTINE_NOTICE) / CLANDESTINE_DAY)
    const records = await matches.toArray()
    const changes = new Map<string, ClandestineMatch>()
    const removals: string[] = []
    const jobs: { job: SportJob; affectsWallet: boolean; started: boolean; couldBeDone: boolean }[] = []

    for (let day = schedule.lastGeneratedDay + 1; day <= horizon; day++) {
      const random = seededRandom(crypto.getRandomValues(new Uint32Array(1))[0])
      const plan = planClandestineDay(day, schedule.nextEligibleStartAt, random)
      schedule.nextEligibleStartAt = plan.nextEligibleStartAt
      schedule.lastGeneratedDay = day
      for (const startAt of plan.starts) {
        if (startAt <= time) continue
        const match = newMatch(startAt)
        records.push(match)
        changes.set(match.id, match)
      }
    }

    const participant = records.find(match => match.fighter && match.phase !== 'settled')
    if (participant) {
      const displaced = replanHidden(records, participant, time)
      for (const match of displaced.changed) changes.set(match.id, match)
      for (const id of displaced.removed) { changes.delete(id); removals.push(id) }
      const lastShift = Math.max(0, ...displaced.changed.map(match => match.startAt))
      const horizonEnd = (schedule.lastGeneratedDay + 1) * CLANDESTINE_DAY
      if (lastShift + MAX_CLANDESTINE_GAP_MS >= horizonEnd) {
        schedule.nextEligibleStartAt = Math.max(schedule.nextEligibleStartAt, lastShift + MAX_CLANDESTINE_GAP_MS)
      }
    }
    const removed = new Set(removals)
    let observing = false
    for (const match of records) {
      if (removed.has(match.id) || match.fighter) continue
      if (participant && match.phase === 'hidden') continue
      if (match.sportVersion !== SPORT_VERSION) {
        if (isObsoleteSport(match.sportVersion)) removals.push(match.id)
        continue
      }
      if (!hasClandestineAudience(match) && (match.phase === 'settled' || match.startAt + MAX_SPORT_DURATION <= time)) {
        changes.delete(match.id)
        removals.push(match.id)
        continue
      }
      if (match.phase === 'settled') continue
      if (advanceClandestineMarket(match, time)) changes.set(match.id, match)
      if (!match.frozen) continue
      const started = time >= match.startAt
      if (started && match.phase !== 'live') {
        match.phase = 'live'
        changes.set(match.id, match)
      }
      const timeline = match.timeline
      if (!timeline && !match.failed) {
        const { id, elo, sportSeed, timingSeed, sportVersion, appearanceSeed } = match
        const lastKnownMove = match.pendingMoves?.at(-1)?.[1] ?? 0
        jobs.push({ job: { id, elo, sportSeed, timingSeed, sportVersion, appearanceSeed }, affectsWallet: !!match.player,
          started, couldBeDone: started && time - match.startAt >= lastKnownMove })
      }
      if (!started || (!match.failed && (!timeline || time < match.startAt + timeline.elapsed))) {
        observing ||= started
        continue
      }

      const outcome = timeline?.outcome ?? 'void'
      const reason = timeline?.reason ?? 'Incident technique'
      const endedAt = timeline ? match.startAt + timeline.elapsed : time
      applyActiveCooldown(schedule, match, endedAt)
      const recap = settleClandestine(match, outcome, reason, time)
      if (recap) {
        const balance = BigInt(wallet.coins) + recap.delta
        if (!Number.isSafeInteger(Number(balance))) throw new Error('Solde clandestin hors capacité.')
        wallet.coins = Number(balance)
      }
      if (recap || match.viewedDetails) {
        match.phase = 'settled'
        match.result = { outcome, reason }
        match.recap = recap
        changes.set(match.id, match)
      } else {
        changes.delete(match.id)
        removals.push(match.id)
      }
    }

    if (changes.size) await matches.bulkPut([...changes.values()])
    if (removals.length) await matches.bulkDelete(removals)
    if (!storedSchedule || changes.size || removals.length || observing || schedule.lastGeneratedDay !== saved.lastGeneratedDay) {
      schedule.observedAt = time
      await scheduler.put(schedule, key)
    }
    jobs.sort((a, b) => Number(b.affectsWallet) - Number(a.affectsWallet) || Number(b.started) - Number(a.started))
    return { time, job: jobs.find(({ job }) => !preparations.has(job.id))?.job,
      waiting: beforeWalletOperation ? jobs.find(item => item.affectsWallet && item.couldBeDone)?.job : undefined }
  }

  function prepare(job: SportJob) {
    const existing = preparations.get(job.id)
    if (existing) return existing
    function onProgress(moves: TimedMove[]) {
      void db.transaction('rw', matches, async () => {
        const match = await matches.get(job.id)
        if (!match || !match.frozen || match.timeline || match.failed || match.sportVersion !== job.sportVersion) return false
        if ((match.pendingMoves?.length ?? 0) >= moves.length) return false
        await matches.update(job.id, { pendingMoves: moves })
        return true
      }).then(changed => {
        if (changed) progressListeners.get(job.id)?.forEach(resolve => resolve())
      }).catch(console.error)
    }
    const preparation = runSport(job, onProgress).catch(() => runSport(job, onProgress)).catch(() => ({ failed: true }) as const)
      .then(response => db.transaction('rw', matches, async () => {
        const match = await matches.get(job.id)
        if (!match || !match.frozen || match.timeline || match.failed || match.sportVersion !== job.sportVersion) return
        await matches.update(job.id, { ...response, pendingMoves: undefined })
      })).finally(() => { preparations.delete(job.id) })
    preparations.set(job.id, preparation)
    return preparation
  }

  async function waitForProgress(job: SportJob) {
    const listeners = progressListeners.get(job.id) ?? new Set<() => void>()
    progressListeners.set(job.id, listeners)
    let resolveUpdate = () => {}
    const update = new Promise<void>(resolve => { resolveUpdate = resolve })
    listeners.add(resolveUpdate)
    try { await Promise.race([prepare(job), update]) }
    finally {
      listeners.delete(resolveUpdate)
      if (!listeners.size) progressListeners.delete(job.id)
    }
  }

  function synchronize() {
    if (syncing) return syncing
    syncing = db.transaction('rw', [...tables, profiles], async () => {
      const profile = await profiles.get(key)
      if (!profile) return
      const wallet = { coins: profile.coins }
      const { job } = await advance(wallet, Date.now(), false)
      if (wallet.coins !== profile.coins) await profiles.update(key, { coins: wallet.coins })
      return job
    }).then(job => {
      if (job && !background) {
        background = prepare(job).then(() => synchronize()).catch(error => console.error(error))
          .finally(() => { background = undefined })
      }
    }).finally(() => { syncing = undefined })
    return syncing
  }

  function applyViewer(command: ViewerCommand) {
    return db.transaction('rw', matches, async () => {
      const match = await matches.get(command.id)
      if (match?.sportVersion !== SPORT_VERSION || (match.fighter && command.name === 'clandestineWatch')) return { changed: false }
      if (command.name === 'clandestineAcknowledge') {
        if (match?.phase !== 'settled') return { changed: false }
        await matches.delete(match.id)
      } else {
        if (match?.phase !== 'live' || match.viewedDetails) return { changed: false }
        await matches.update(match.id, { viewedDetails: true })
      }
      return { changed: true }
    })
  }

  async function applyBet(wallet: Pick<Profile, 'coins'>, command: BetCommand, now: number) {
    const match = await matches.get(command.id)
    if (match?.sportVersion !== SPORT_VERSION) return { changed: false, message: 'Cette rencontre est terminée.' }
    if (match.fighter) return { changed: false, message: 'Tu ne peux pas miser sur ta propre rencontre.' }
    if (match.player?.requests.includes(command.request)) return { changed: false }
    if (match.phase !== 'open' || now < match.revealAt || now >= match.betCloseAt) return { changed: false, message: 'Les mises sont closes.' }
    const { side, stake, request } = command
    if (side !== 'w' && side !== 'b') return { changed: false, message: 'Choisis un camp.' }
    if (match.player && side !== match.player.side) return { changed: false, message: 'Tu peux ajouter des jetons sur le camp que tu as choisi.' }
    if (!Number.isSafeInteger(stake) || stake <= 0) return { changed: false, message: 'Saisis un nombre entier de jetons.' }
    if (stake > wallet.coins) return { changed: false, message: 'Ton solde ne suffit plus.' }
    const totalStake = (match.player?.stake ?? 0) + stake
    if (!Number.isSafeInteger(totalStake)) return { changed: false, message: 'La mise totale dépasse la limite de stockage.' }
    wallet.coins -= stake
    match.player = { side, stake: totalStake, requests: [...(match.player?.requests ?? []), request] }
    match.totals[side] += BigInt(stake)
    await matches.put(match)
    return { changed: true, audio: 'coin' as const }
  }

  async function readPublic() {
    const active = await matches.where('phase').anyOf('open', 'locked', 'live', 'settled').toArray()
    const profile = active.some(match => match.fighter && match.phase === 'settled') ? await profiles.get(key) : undefined
    const history = new Set(profile?.history.map(entry => entry.id) ?? [])
    return active.filter(match => !match.fighter || match.phase !== 'settled' || history.has(match.id))
      .flatMap(match => publicClandestineMatch(match) ?? []).sort((a, b) => a.startAt - b.startAt)
  }

  async function readFrame(id: string, knownPly: number) {
    const frame = await db.transaction('rw', tables, async () => {
      const match = await matches.get(id)
      if (match?.sportVersion !== SPORT_VERSION || match.fighter || (match.phase !== 'live' && match.phase !== 'settled')) return
      if (match.phase === 'settled' && !hasClandestineAudience(match)) return
      const clock = await scheduler.get(key)
      const time = logicalTime(clock?.observedAt ?? 0, Date.now())
      if (match.phase === 'live' && time >= clandestineLiveUntil(match)) return
      const elapsed = time - match.startAt
      const trajectory = match.timeline ?? (match.pendingMoves && { moves: match.pendingMoves })
      const moves = trajectory?.moves ?? []
      const ply = releasedMoveCount(moves, elapsed)
      if (ply === knownPly) return
      if (clock && ply > releasedMoveCount(moves, clock.observedAt - match.startAt)) {
        await scheduler.update(key, { observedAt: time })
      }
      return { trajectory, elapsed, appearanceSeed: sportAppearanceSeed(match) }
    })
    return frame && clandestinePosition(frame.trajectory, frame.elapsed, frame.appearanceSeed)
  }

  return { tables, advance, waitForProgress, synchronize, applyViewer, applyBet, readPublic, readFrame }
}

function newMatch(startAt: number) {
  const id = crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint32Array(4)), part => part.toString(16).padStart(8, '0')).join('')
  return createClandestineMatch(startAt, id, crypto.getRandomValues(new Uint32Array(8)))
}
