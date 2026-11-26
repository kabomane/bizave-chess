import type Dexie from 'dexie'
import type { Table } from 'dexie'
import type { Color } from '../chess/engine'
import type { SportResponse } from '../chess/clandestine.worker'
import {
  advanceClandestineMarket, clandestineBetBalance, CLANDESTINE_BET_LEAD, CLANDESTINE_DAY, CLANDESTINE_NOTICE, createClandestineMatch,
  hasClandestineAudience, planClandestineDay, publicClandestineMatch, releasedMoveCount, settleClandestine,
  type ClandestineMatch, type ClandestineSchedule, type SportJob,
} from '../game/clandestine'
import { clandestinePosition, sportAppearanceSeed } from '../game/clandestineSport'
import { seededRandom } from '../game/economy'
import type { Profile } from '../game/model'

type BetCommand = { name: 'clandestineBet'; id: string; side: Color; stake: number; request: string }
type ViewerCommand = { name: 'clandestineWatch' | 'clandestineAcknowledge'; id: string }
export type ClandestineCommand = BetCommand | ViewerCommand | { name: 'clandestineTest' }

// With 96 possible pawn moves and 30 captures, the draw policy bounds the gap between zeroing moves.
const MAX_SPORT_DURATION = (96 + 30 + 1) * 100 * 9500

function runSport(job: SportJob): Promise<SportResponse> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('../chess/clandestine.worker.ts', import.meta.url), { type: 'module' })
    const timer = setTimeout(() => {
      worker.terminate()
      reject(new Error('Le calcul de la rencontre a dépassé le délai technique.'))
    }, 45_000)
    const stop = () => { clearTimeout(timer); worker.terminate() }
    worker.onmessage = ({ data }: MessageEvent<SportResponse>) => { stop(); resolve(data) }
    worker.onerror = event => { event.preventDefault(); stop(); reject(new Error(event.message)) }
    worker.onmessageerror = () => { stop(); reject(new Error('Trajectoire clandestine illisible.')) }
    worker.postMessage(job)
  })
}

export function createClandestineStorage(db: Dexie, matches: Table<ClandestineMatch, string>,
  scheduler: Table<ClandestineSchedule, string>, profiles: Table<Profile, string>, key: string) {
  const tables = [matches, scheduler]
  const preparations = new Map<string, Promise<void>>()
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
    const schedule = { ...saved }
    const horizon = Math.floor((time + CLANDESTINE_NOTICE) / CLANDESTINE_DAY)
    const records = await matches.toArray()
    const changes = new Map<string, ClandestineMatch>()
    const removals: string[] = []
    const jobs: { job: SportJob; affectsWallet: boolean; started: boolean }[] = []

    for (let day = schedule.lastGeneratedDay + 1; day <= horizon; day++) {
      const random = seededRandom(crypto.getRandomValues(new Uint32Array(1))[0])
      const plan = planClandestineDay(day, schedule.nextEligibleStartAt, random)
      schedule.nextEligibleStartAt = plan.nextEligibleStartAt
      schedule.lastGeneratedDay = day
      for (const startAt of plan.starts) {
        if (startAt + MAX_SPORT_DURATION <= time) continue
        const match = newMatch(startAt)
        records.push(match)
        changes.set(match.id, match)
      }
    }

    let observing = false
    for (const match of records) {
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
        jobs.push({ job: { id, elo, sportSeed, timingSeed, sportVersion, appearanceSeed }, affectsWallet: !!match.player && !match.test, started })
      }
      if (!started || (!match.failed && (!timeline || time < match.startAt + timeline.elapsed))) {
        observing ||= started
        continue
      }

      const outcome = timeline?.outcome ?? 'void'
      const reason = timeline?.reason ?? 'Incident technique'
      const recap = settleClandestine(match, outcome, reason, time)
      if (recap && !match.test) {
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
      waiting: beforeWalletOperation ? jobs.find(item => item.affectsWallet && item.started)?.job : undefined }
  }

  function prepare(job: SportJob) {
    const existing = preparations.get(job.id)
    if (existing) return existing
    const preparation = runSport(job).catch(() => runSport(job)).catch(() => ({ failed: true }) as const)
      .then(response => db.transaction('rw', matches, async () => {
        const match = await matches.get(job.id)
        if (!match || !match.frozen || match.timeline || match.failed || match.sportVersion !== job.sportVersion) return
        await matches.update(job.id, response)
      })).finally(() => { preparations.delete(job.id) })
    preparations.set(job.id, preparation)
    return preparation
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

  function startTest() {
    return db.transaction('rw', tables, async () => {
      const clock = await scheduler.get(key)
      const now = logicalTime(clock?.observedAt ?? 0, Date.now())
      const match = newMatch(now + 60_000 + CLANDESTINE_BET_LEAD)
      match.test = true
      match.revealAt = now
      match.betCloseAt = now + 60_000
      advanceClandestineMarket(match, now)
      await matches.add(match)
      return { changed: true, audio: 'tap' as const, clandestineTestId: match.id }
    })
  }

  async function applyBet(wallet: Pick<Profile, 'coins'>, command: BetCommand, now: number) {
    const match = await matches.get(command.id)
    if (!match) return { changed: false, message: 'Cette rencontre est terminée.' }
    if (match.player?.requests.includes(command.request)) return { changed: false }
    if (match.phase !== 'open' || now < match.revealAt || now >= match.betCloseAt) return { changed: false, message: 'Les mises sont closes.' }
    const { side, stake, request } = command
    if (side !== 'w' && side !== 'b') return { changed: false, message: 'Choisis un camp.' }
    if (match.player && side !== match.player.side) return { changed: false, message: 'Tu peux ajouter des jetons sur le camp que tu as choisi.' }
    if (!Number.isSafeInteger(stake) || stake <= 0) return { changed: false, message: 'Saisis un nombre entier de jetons.' }
    if (stake > clandestineBetBalance(wallet.coins, match)) return { changed: false, message: 'Ton solde ne suffit plus.' }
    const totalStake = (match.player?.stake ?? 0) + stake
    if (!Number.isSafeInteger(totalStake)) return { changed: false, message: 'La mise totale dépasse la limite de stockage.' }
    if (!match.test) wallet.coins -= stake
    match.player = { side, stake: totalStake, requests: [...(match.player?.requests ?? []), request] }
    match.totals[side] += BigInt(stake)
    await matches.put(match)
    return { changed: true, audio: 'coin' as const }
  }

  async function readPublic() {
    const active = await matches.where('phase').anyOf('open', 'locked', 'live', 'settled').toArray()
    return active.flatMap(match => publicClandestineMatch(match) ?? []).sort((a, b) => a.startAt - b.startAt)
  }

  async function readFrame(id: string, knownPly: number) {
    const frame = await db.transaction('rw', tables, async () => {
      const match = await matches.get(id)
      if (!match || (match.phase !== 'live' && match.phase !== 'settled')) return
      if (match.phase === 'settled' && !hasClandestineAudience(match)) return
      const clock = await scheduler.get(key)
      const time = logicalTime(clock?.observedAt ?? 0, Date.now())
      const elapsed = time - match.startAt
      if (!match.timeline && elapsed >= 500) return
      const ply = releasedMoveCount(match.timeline?.moves ?? [], elapsed)
      if (ply === knownPly) return
      if (clock && match.timeline && ply > releasedMoveCount(match.timeline.moves, clock.observedAt - match.startAt)) {
        await scheduler.update(key, { observedAt: time })
      }
      return { timeline: match.timeline, elapsed, appearanceSeed: sportAppearanceSeed(match), sportVersion: match.sportVersion }
    })
    return frame && clandestinePosition(frame.timeline, frame.elapsed, frame.appearanceSeed, frame.sportVersion)
  }

  return { tables, advance, prepare, synchronize, startTest, applyViewer, applyBet, readPublic, readFrame }
}

function newMatch(startAt: number) {
  const id = crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint32Array(4)), part => part.toString(16).padStart(8, '0')).join('')
  return createClandestineMatch(startAt, id, crypto.getRandomValues(new Uint32Array(8)))
}
