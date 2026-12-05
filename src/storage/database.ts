import Dexie, { type EntityTable, type Table } from 'dexie'
import engine, { type Move } from '../chess/engine'
import { ABANDONMENT_REASON, remainingSuspension, SUSPENSION_MESSAGE } from '../game/abandonment'
import { BOARD_THEMES, startingBoardCollection, type BoardTheme } from '../game/boardThemes'
import { emptyTileCollection, equipTile, TILE_CATALOG, type TileId } from '../game/boardTiles'
import { advanceClandestineMarket, CLANDESTINE_DAY, MAX_CLANDESTINE_GAP_MS, isObsoleteSport, marketFees, safeFees, settleClandestineMarket,
  type ClandestineActiveMatch, type ClandestineMatch, type ClandestineSchedule } from '../game/clandestine'
import { activeBlock, activeOpponent, activeOutcome, ACTIVE_INCIDENT, applyActiveCooldown, canCheckIn, createActiveMatch,
  FORFEIT_REASON, isProtectedPassive, replanHidden } from '../game/clandestineActive'
import { hourglassAt, hourglassDeadline } from '../game/hourglass'
import { CONFIG, eloAfter, cost, LIMIT, MIN_KING_PRICE, resale, setPrice, SLOTS, TYPES, type ArmyType, type StandardVariant } from '../game/config'
import { dailyRewardDay, dailyRewardForLogin } from '../game/dailyReward'
import { equippedKing, kingFinishes, merchant, newPiece, reserve, seededRandom } from '../game/economy'
import { availableNpcOffer, freshMarket, makeListing, marketHasUpdates, offerExpiresAt, progressListing, validAskingPrice } from '../game/marketplace'
import { activeBotDue, beginMatch, finished, makeLineup, playMove, readyMatch, settleMatch, timedOut, validLineup } from '../game/match'
import type { Game, History, Piece, Preset, Profile, Save, Settings, Summary } from '../game/model'
import { emptyEquipment, equipTimeEquipment, EQUIPMENT_USES, INCREMENT_CATALOG, normalizeClocks, TIMER_CATALOG, TIMEOUT_REASON,
  type IncrementType, type TimerType } from '../game/timers'
import { createClandestineStorage, type ClandestineCommand } from './clandestine'
import { discardLegacySave, linkLegacyReceipt, migrateSave, migrateSettings } from './legacy'

type Purchase = 'buy' | 'buySet' | 'offer' | 'theme' | 'tile' | 'marketBuy' | 'timer' | 'increment'
type LedgerEntry = {
  id?: number
  kind: Purchase | 'claim' | 'sell' | 'match' | 'marketSell'
  at: number
  amount: number
  reference?: string
}
type MoveRequest = Pick<Move, 'from' | 'to' | 'promo'>
type GameAction = { id: string; ply: number }
export type Command =
  | { name: 'claim'; day: number }
  | { name: 'resetSave' }
  | { name: 'buy'; type: ArmyType; variant: StandardVariant }
  | { name: 'buySet'; variant: StandardVariant }
  | { name: 'offer'; visit: number; index: number }
  | { name: 'sell'; id: number }
  | { name: 'buyTheme' | 'equipTheme'; theme: BoardTheme }
  | { name: 'buyTile'; tile: TileId }
  | { name: 'equipTile'; slot: number; tile: TileId | null }
  | { name: 'marketBuy'; slot: number }
  | { name: 'marketList'; pieceId: number; price: number }
  | { name: 'marketWithdraw'; listingId: string }
  | { name: 'syncMarket' }
  | { name: 'preset'; preset: Preset }
  | { name: 'slot'; square: string; id: number | null }
  | { name: 'equipKing'; id: number | null }
  | { name: 'buyTimer'; type: TimerType }
  | { name: 'buyIncrement'; type: IncrementType }
  | { name: 'equipTimer' | 'equipIncrement'; id: number | null }
  | { name: 'start'; id: string }
  | ({ name: 'ready' | 'resign' | 'timeout' } & GameAction)
  | ({ name: 'activeBotPlan'; move: MoveRequest | null } & GameAction)
  | ({ name: 'move'; move: MoveRequest; by: 'player' | 'bot' } & GameAction)
  | ClandestineCommand

export type Feedback = {
  changed: boolean
  amount?: number
  message?: string
  audio?: 'tap' | 'coin' | 'move' | 'capture' | 'check' | 'end'
  summary?: Summary
  finalPosition?: Game
}

const KEY = 'local'
export const unlimitedTokens = import.meta.env.DEV && import.meta.env.VITE_UNLIMITED_TOKENS === '1'
const db = new Dexie('chess-project') as Dexie & {
  profile: Table<Profile, string>
  inventory: EntityTable<Piece, 'id'>
  active: Table<Game, string>
  receipts: Table<Summary, string>
  ledger: Table<LedgerEntry, number>
  settings: Table<Settings, string>
  clandestineMatches: Table<ClandestineMatch, string>
  clandestineScheduler: Table<ClandestineSchedule, string>
}

db.version(1).stores({
  profile: '',
  inventory: 'id',
  active: '',
  receipts: 'id, date',
  ledger: '++id, at',
  settings: '',
})

db.version(2).stores({ ledger: '++id, at, kind' }).upgrade(async transaction => {
  const profiles = transaction.table<Profile, string>('profile')
  const receipts = transaction.table<Summary, string>('receipts')
  const ledger = transaction.table<LedgerEntry, number>('ledger')
  const profile = await profiles.get(KEY)
  const history = (profile?.history ?? []).slice(0, CONFIG.historyLimit)
  const legacy = await receipts.where('id').startsWith('legacy-summary-').first()
  if (legacy) linkLegacyReceipt(history, legacy)

  if (profile) {
    profile.history = history
    const latest = profile.lastSummary
    if (latest && !history.some(entry => entry.id === latest.id)) profile.lastSummary = null
    await profiles.put(profile, KEY)
  }
  await pruneMatchRecords(history, receipts, ledger)
})

db.version(3).stores({}).upgrade(async transaction => {
  await transaction.table<Profile & { marketStock?: unknown }, string>('profile').toCollection().modify(profile => {
    delete profile.marketStock
    profile.market ??= freshMarket()
  })
})

db.version(4).stores({}).upgrade(async transaction => {
  const settings = transaction.table<Settings & { devMode: boolean }, string>('settings')
  const previous = await settings.get(KEY)
  if (previous) await settings.put({ theme: previous.theme, sound: previous.sound, devMode: false }, KEY)
})

db.version(5).stores({ clandestineMatches: 'id, phase', clandestineScheduler: '' })
db.version(6).stores({}).upgrade(async transaction => {
  type PreviousMatch = Omit<ClandestineMatch, 'player'> & {
    aliases?: unknown
    player?: { side: 'w' | 'b'; stake: number; request?: string; requests?: string[] }
  }
  await transaction.table<PreviousMatch, string>('clandestineMatches').toCollection().modify(match => {
    delete match.aliases
    if (match.player) {
      match.player.requests ??= match.player.request ? [match.player.request] : []
      delete match.player.request
    }
  })
})
db.version(7).stores({}).upgrade(async transaction => {
  const profiles = transaction.table<Profile, string>('profile')
  const profile = await profiles.get(KEY)
  const lowListings = profile?.market?.listings.filter(listing => listing.price < MIN_KING_PRICE)
  if (!profile || !lowListings?.length) return
  const inventory = await transaction.table<Piece, number>('inventory').bulkGet(lowListings.map(listing => listing.pieceId))
  for (const [index, listing] of lowListings.entries()) {
    if (inventory[index]?.type === 'k') listing.price = MIN_KING_PRICE
  }
  await profiles.put(profile, KEY)
})
db.version(8).stores({}).upgrade(async transaction => {
  const matches = transaction.table<ClandestineMatch & { watched?: boolean }, string>('clandestineMatches')
  await matches.filter(match => match.phase === 'settled' && !match.player && !match.recap).delete()
  await matches.filter(match => 'watched' in match).modify(match => { delete match.watched })
})
db.version(9).stores({}).upgrade(async transaction => {
  const settings = transaction.table<Settings & { devMode?: boolean }, string>('settings')
  await settings.toCollection().modify(value => { delete value.devMode })
  const matches = transaction.table<ClandestineMatch & { test?: true }, string>('clandestineMatches')
  await matches.filter(match => match.test === true).delete()
})
db.version(10).stores({}).upgrade(async transaction => {
  await transaction.table<Profile, string>('profile').toCollection().modify(profile => {
    profile.timers ??= emptyEquipment()
    profile.increments ??= emptyEquipment()
  })
  await transaction.table<Game, string>('active').toCollection().modify(game => {
    game.clocks = normalizeClocks(game.clocks)
  })
})
db.version(11).stores({}).upgrade(async transaction => {
  await transaction.table<Profile, string>('profile').toCollection().modify(profile => {
    profile.elo = Math.max(CONFIG.eloFloor, profile.elo)
    profile.eloPeak = Math.max(profile.elo, profile.eloPeak ?? profile.elo)
  })
  await transaction.table<Game, string>('active').toCollection().modify(game => {
    game.bot.elo = Math.max(CONFIG.eloFloor, game.bot.elo)
  })
  const matches = transaction.table<ClandestineMatch, string>('clandestineMatches')
  const purged = await matches.filter(match => isObsoleteSport(match.sportVersion)).delete()
  if (purged && !await matches.count()) await transaction.table('clandestineScheduler').clear()
})
db.version(12).stores({}).upgrade(transaction =>
  transaction.table<ClandestineMatch, string>('clandestineMatches').toCollection().modify(match => { match.kind ??= 'passive' }))
const clandestine = createClandestineStorage(db, db.clandestineMatches, db.clandestineScheduler, db.profile, KEY)
const saveTables = [db.profile, db.inventory, db.active, db.receipts, db.ledger, ...clandestine.tables]
export async function synchronizeClandestine() {
  await db.transaction('rw', saveTables, async () => {
    if (!(await db.profile.get(KEY))?.clandestineEntry) return
    const save = await readSnapshot()
    if (!save) return
    const before = inventorySnapshot(save)
    if (await advanceActive(save, await activeTime())) await writeSave(save, before)
  })
  await clandestine.synchronize()
}

export const readActiveCooldown = async () => (await db.clandestineScheduler.get(KEY))?.activeCooldownUntil ?? 0
export const readClandestine = clandestine.readPublic
export const readClandestineFrame = clandestine.readFrame

async function pruneMatchRecords(history: History[], receipts: Table<Summary, string>, ledger: Table<LedgerEntry, number>) {
  const retained = new Set(history.map(entry => entry.id))
  await receipts.filter(receipt => !retained.has(receipt.id)).delete()
  await ledger.where('kind').equals('match').and(entry => !entry.reference || !retained.has(entry.reference)).delete()
}

async function recordMatch(save: Save, game: Game, result: Summary['result'], why: string, now: number, observedAt = now) {
  if (game.clandestine) {
    const exact = why === TIMEOUT_REASON
      ? hourglassDeadline(game.clandestine.hourglass) : now
    const match = await db.clandestineMatches.get(game.id)
    if (!match?.fighter || match.phase !== 'live') throw new Error('Rencontre active introuvable.')
    const outcome = activeOutcome(game.me, result)
    game.clandestine.fees = safeFees(settleClandestineMarket(match, outcome, why, exact).fees)
    game.clandestine.hourglass = { ...game.clandestine.hourglass, remaining: hourglassAt(game.clandestine.hourglass, exact), since: exact }
    await closeActive(save, match, outcome, why, exact, observedAt)
    now = exact
  }
  const summary = settleMatch(save, game, result, why, now)
  await persistReceipt(save, summary, now)
  return summary
}

async function persistReceipt(save: Save, summary: Summary, now: number) {
  await db.receipts.add(summary)
  await db.ledger.add({ kind: 'match', amount: summary.total, reference: summary.id, at: now })
  await pruneMatchRecords(save.history, db.receipts, db.ledger)
}

async function finishMatch(save: Save, game: Game, result: Summary['result'], why: string, now: number): Promise<Feedback> {
  const summary = await recordMatch(save, game, result, why, now)
  return { changed: true, summary, finalPosition: why === ABANDONMENT_REASON ? undefined : game, audio: result === 'win' ? 'end' : 'tap' }
}

const defaults: Settings = { theme: 'system', sound: true }

function freshSave(now: number): Save {
  const save: Save = {
    coins: CONFIG.coins, nextId: 1, pieces: [], lineup: null,
    stats: { games: 0, wins: 0, losses: 0, draws: 0, earned: 0, spent: 0, sold: 0, captures: 0, lost: 0, promos: 0 },
    history: [], game: null, lastSummary: null, elo: CONFIG.eloStart, eloPeak: CONFIG.eloStart,
    seed: crypto.getRandomValues(new Uint32Array(1))[0], merchantBought: { visit: null, idx: [] },
    boardCollection: startingBoardCollection(),
    boardTiles: emptyTileCollection(),
    timers: emptyEquipment(), increments: emptyEquipment(),
    market: freshMarket(),
  }
  for (const type of ['r', 'n', 'b', 'q', 'p'] as const) {
    const count = { r: 2, n: 2, b: 2, q: 1, p: 8 }[type]
    for (let i = 0; i < count; i++) newPiece(save, type, 'départ', 'bois', now)
  }
  return save
}

async function writeSave(save: Save, previous: Map<number, Piece>) {
  const { pieces, game, ...profile } = save
  const removed = new Set(previous.keys())
  const updated = pieces.filter(piece => {
    removed.delete(piece.id)
    const before = previous.get(piece.id)
    return before?.status !== piece.status || before?.kingStreak !== piece.kingStreak
  })
  await db.profile.put(profile, KEY)
  if (updated.length) await db.inventory.bulkPut(updated)
  if (removed.size) await db.inventory.bulkDelete([...removed])
  if (game) await db.active.put(game, KEY)
  else await db.active.delete(KEY)
}

async function registerDailyReward(profile: Profile, now: number) {
  const dailyReward = dailyRewardForLogin(profile, now)
  if (dailyReward !== profile.dailyReward) await db.profile.update(KEY, { dailyReward })
}

export function synchronizeDailyReward(now: number) {
  return db.transaction('rw', db.profile, async () => {
    const profile = await db.profile.get(KEY)
    if (profile) await registerDailyReward(profile, now)
  })
}

export function initialize() {
  return db.transaction('rw', [...saveTables, db.settings], async () => {
    const now = Date.now()
    let resumedReceipt: Summary | undefined
    const profile = await db.profile.get(KEY)
    if (!profile) {
      const save = migrateSave(freshSave(now))
      save.dailyReward = dailyRewardForLogin(save, now)
      if (save.lastSummary) await db.receipts.add(save.lastSummary)
      if (save.game && !save.game.intro) {
        const end = finished(save.game)
        if (end) await recordMatch(save, save.game, ...end, now)
      }
      await writeSave(save, new Map())
    } else if (profile.clandestineEntry) {
      await registerDailyReward(profile, now)
      const save = await readSnapshot()
      if (save) {
        const before = inventorySnapshot(save)
        const previousReceipt = save.lastSummary?.id
        if (await advanceActive(save, await activeTime())) {
          await writeSave(save, before)
          if (save.lastSummary?.id !== previousReceipt) resumedReceipt = save.lastSummary ?? undefined
        }
      }
    } else {
      await registerDailyReward(profile, now)
      const active = await db.active.get(KEY)
      if (active) {
        active.clocks = normalizeClocks(active.clocks)
        const end = !active.clandestine && timedOut(active, now)
        if (end) {
          const save = await readSnapshot()
          if (save) {
            const previous = new Map(save.pieces.map(piece => [piece.id, { ...piece }]))
            resumedReceipt = await recordMatch(save, active, ...end, now)
            await writeSave(save, previous)
          }
        }
      }
    }
    if (!await db.settings.get(KEY)) await db.settings.put(migrateSettings(defaults), KEY)
    return resumedReceipt
  })
}

async function resetSave(): Promise<Feedback> {
  await db.transaction('rw', saveTables, async () => {
    await Promise.all(saveTables.map(table => table.clear()))
    const now = Date.now()
    const save = freshSave(now)
    save.dailyReward = dailyRewardForLogin(save, now)
    await writeSave(save, new Map())
  })
  discardLegacySave()
  return { changed: true }
}

async function readSnapshot(): Promise<Save | undefined> {
  const [profile, pieces, active] = await Promise.all([db.profile.get(KEY), db.inventory.toArray(), db.active.get(KEY)])
  return profile && {
    ...profile, boardCollection: profile.boardCollection ?? startingBoardCollection(), market: profile.market ?? freshMarket(),
    boardTiles: profile.boardTiles ?? emptyTileCollection(),
    timers: profile.timers ?? emptyEquipment(), increments: profile.increments ?? emptyEquipment(),
    pieces, game: active ? { ...active, clocks: normalizeClocks(active.clocks) } : null,
  }
}

export const readSave = () => db.transaction('r', [db.profile, db.inventory, db.active], readSnapshot)
export const readSettings = () => db.settings.get(KEY)
export const readReceipt = (id: string) => db.receipts.get(id)

export function markMerchantSeen(visit: number) {
  return db.transaction('rw', db.profile, async () => {
    const profile = await db.profile.get(KEY)
    if (!profile || profile.merchantSeenVisit === visit) return
    const stock = merchant(profile, Date.now())
    if (stock.open && stock.visit === visit) await db.profile.update(KEY, { merchantSeenVisit: visit })
  })
}

export function changeSettings(change: Partial<Settings>) {
  return db.transaction('rw', db.settings, async () => {
    await db.settings.put({ ...defaults, ...await db.settings.get(KEY), ...change }, KEY)
  })
}

const commandsWithoutWallet = new Set<Command['name']>(['preset', 'slot', 'start', 'equipKing', 'equipTheme', 'equipTile',
  'equipTimer', 'equipIncrement', 'marketList', 'marketWithdraw'])

export function randomId() {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), part => part.toString(16).padStart(8, '0')).join('')
}

export async function commit(command: Command): Promise<Feedback> {
  if (command.name === 'resetSave') return resetSave()
  if (command.name === 'clandestineWatch' || command.name === 'clandestineAcknowledge') return clandestine.applyViewer(command)
  let waitingSaveSeed: number | undefined
  while (true) {
    const result = await db.transaction('rw', saveTables, async () => {
      const save = await readSnapshot()
      if (!save || (waitingSaveSeed !== undefined && waitingSaveSeed !== save.seed)) return { feedback: { changed: false } }
      const wallTime = Date.now()
      if ((command.name === 'start' || command.name === 'clandestineActiveRegister') && remainingSuspension(save, wallTime)) {
        return { feedback: { changed: false, message: SUSPENSION_MESSAGE } }
      }
      const now = save.clandestineEntry ? await activeTime() : wallTime
      if (save.clandestineEntry) {
        const before = inventorySnapshot(save)
        const previousReceipt = save.lastSummary?.id
        if (await advanceActive(save, now)) {
          await writeSave(save, before)
          if (save.lastSummary?.id !== previousReceipt) return { feedback: { changed: true, summary: save.lastSummary ?? undefined } }
        }
        if (command.name === 'activeBotPlan') {
          const game = save.game
          const active = game?.clandestine
          if (!game || !active || game.id !== command.id || game.moves.length !== command.ply ||
              game.pos.turn === game.me || active.botMove) return { feedback: { changed: false } }
          const move = command.move
          const legal = move && engine.legal(game.pos).some(candidate => candidate.from === move.from && candidate.to === move.to &&
            candidate.promo === (move.promo ?? null))
          if (!move || !legal) {
            const match = await db.clandestineMatches.get(game.id)
            if (!match?.fighter) return { feedback: { changed: false } }
            await voidActive(save, match, now)
          } else {
            active.botMove = { from: move.from, to: move.to, promo: move.promo ?? null }
            await advanceActive(save, now)
          }
          await writeSave(save, before)
          return { feedback: { changed: true, summary: save.lastSummary?.id !== previousReceipt ? save.lastSummary ?? undefined : undefined } }
        }
        if (command.name === 'clandestineActiveCheckIn') {
          const match = await db.clandestineMatches.get(command.id)
          if (save.clandestineEntry !== command.id || !match?.fighter || !canCheckIn(match, now)) {
            return { feedback: { changed: false } }
          }
          if (match.fighter.checkInAt !== undefined) return { feedback: { changed: false } }
          match.fighter.checkInAt = now
          await db.clandestineMatches.put(match)
          return { feedback: { changed: true } }
        }
        if (command.name === 'start') return { feedback: { changed: false, message: 'Une clandestine est réservée. Le solo est verrouillé.' } }
        if (!save.game && await reservedMutation(save.clandestineEntry!, command)) {
          return { feedback: { changed: false, message: 'Cette composition est réservée pour ta clandestine.' } }
        }
      }
      if (command.name === 'activeBotPlan' || command.name === 'clandestineActiveCheckIn') return { feedback: { changed: false } }
      const { game } = save
      const gameAction = command.name === 'ready' || command.name === 'resign' || command.name === 'move' || command.name === 'timeout'
      if (gameAction && (!game || command.id !== game.id || command.ply !== game.moves.length)) return { feedback: { changed: false } }
      const end = game && !game.clandestine && timedOut(game, now)
      if (command.name === 'timeout' && !end) return { feedback: { changed: false } }
      const previous = new Map(save.pieces.map(piece => [piece.id, { ...piece }]))
      if (game && end) {
        const feedback = await finishMatch(save, game, ...end, now)
        await writeSave(save, previous)
        return { feedback }
      }
      // A timed move must not wait for an unrelated clandestine simulation to complete.
      if (gameAction && game && (game.clandestine || game.clocks.w || game.clocks.b)) {
        const feedback = await applyCommand(save, command, now)
        if (feedback.changed) await writeSave(save, previous)
        return { feedback }
      }
      const previousCoins = save.coins
      const marketChanged = marketHasUpdates(save.market, now)
      const { time, waiting } = await clandestine.advance(save, now, marketChanged || !commandsWithoutWallet.has(command.name))
      if (waiting) {
        waitingSaveSeed = save.seed
        if (save.coins !== previousCoins) await db.profile.update(KEY, { coins: save.coins })
        return { waiting }
      }
      const sales = marketChanged ? settleMarket(save, now) : []
      if (sales.length) await db.ledger.bulkAdd(sales)
      let feedback: Feedback
      switch (command.name) {
        case 'syncMarket': feedback = { changed: marketChanged }; break
        case 'clandestineActiveRegister': feedback = await registerActive(save, command, time); break
        case 'clandestineBet': feedback = await clandestine.applyBet(save, command, time); break
        default: feedback = await applyCommand(save, command, now)
      }
      if (marketChanged || feedback.changed || save.coins !== previousCoins) await writeSave(save, previous)
      return { feedback: sales.length ? { ...feedback, audio: feedback.audio ?? 'coin' as const } : feedback }
    })
    if (result.feedback) return result.feedback
    await clandestine.waitForProgress(result.waiting)
  }
}

function settleMarket(save: Save, now: number): LedgerEntry[] {
  save.market.purchasedSlots = save.market.purchasedSlots.filter(slot => offerExpiresAt(slot) > now)
  const inventory = new Map(save.pieces.map(piece => [piece.id, piece]))
  const sales: LedgerEntry[] = []
  save.market.listings = save.market.listings.filter(listing => {
    const piece = inventory.get(listing.pieceId)
    if (piece?.status !== 'listed') return false
    const outcome = progressListing(listing, cost(piece.type, piece.variant), now)
    if ('schedule' in outcome) {
      listing.schedule = outcome.schedule
      return true
    }
    inventory.delete(piece.id)
    save.coins += listing.price
    save.stats.sold += listing.price
    sales.push({ kind: 'marketSell', at: outcome.soldAt, amount: listing.price, reference: String(piece.id) })
    return false
  })
  if (sales.length) save.pieces = [...inventory.values()]
  return sales
}

function sellReservePiece(save: Save, piece: Piece, price: number) {
  save.pieces = save.pieces.filter(item => item.id !== piece.id)
  if (save.kingFinishId === piece.id) delete save.kingFinishId
  save.lineup = save.lineup && validLineup(save)
  save.coins += price
  save.stats.sold += price
}

async function applyCommand(save: Save, command: Command, now: number): Promise<Feedback> {
  const unchanged = { changed: false }
  async function log(kind: LedgerEntry['kind'], amount: number, reference?: string) {
    await db.ledger.add({ kind, amount, reference, at: now })
  }

  const canBuy = (price: number) => unlimitedTokens || save.coins >= price

  async function pay(kind: Purchase, price: number, reference: string) {
    const amount = unlimitedTokens ? 0 : -price
    save.coins += amount
    save.stats.spent -= amount
    await log(kind, amount, reference)
  }

  const game = save.game
  if (game) {
    if (command.name === 'ready') {
      if (!game.intro) return unchanged
      const end = readyMatch(game, now)
      return end ? finishMatch(save, game, ...end, now) : { changed: true, audio: 'tap' }
    }
    if (game.intro) return unchanged
    if (command.name === 'resign') return finishMatch(save, game, 'loss', ABANDONMENT_REASON, now)
    if (command.name === 'move') {
      if (game.clandestine && command.by === 'bot') return unchanged
      if ((command.by === 'player') !== (game.me === game.pos.turn)) return unchanged
      const preexistingEnd = finished(game)
      if (preexistingEnd) return finishMatch(save, game, ...preexistingEnd, now)
      const played = playMove(save, game, command.move, now)
      if (!played) return unchanged
      if (played.end) return finishMatch(save, game, ...played.end, now)
      return {
        changed: true,
        audio: /[+#]/.test(played.notation) ? 'check' : played.capture ? 'capture' : 'move',
      }
    }
    return unchanged
  }

  switch (command.name) {
    case 'start':
      if (!command.id || await db.receipts.get(command.id)) return unchanged
      save.game = beginMatch(save, command.id, now)
      return { changed: true, audio: 'tap' }
    case 'buyTimer': {
      const model = TIMER_CATALOG.find(item => item.type === command.type)
      if (!model) return unchanged
      if (!canBuy(model.price)) return { changed: false, message: 'Ton solde ne suffit plus.' }
      const { price, ...timer } = model
      const id = save.nextId++
      save.timers.owned.push({ ...timer, id, purchasedAt: now, purchasePrice: price, bonusCurveVersion: 1, remainingUses: EQUIPMENT_USES })
      await pay('timer', price, String(id))
      return { changed: true, audio: 'coin' }
    }
    case 'buyIncrement': {
      const model = INCREMENT_CATALOG.find(item => item.type === command.type)
      if (!model) return unchanged
      if (!canBuy(model.price)) return { changed: false, message: 'Ton solde ne suffit plus.' }
      const { price, ...increment } = model
      const id = save.nextId++
      save.increments.owned.push({ ...increment, id, purchasedAt: now, purchasePrice: price, remainingUses: EQUIPMENT_USES })
      await pay('increment', price, String(id))
      return { changed: true, audio: 'coin' }
    }
    case 'equipTimer':
    case 'equipIncrement':
      return equipTimeEquipment(save, command.name === 'equipTimer' ? 'timers' : 'increments', command.id)
        ? { changed: true, audio: 'tap' }
        : { changed: false, message: 'Cet équipement ne peut plus être utilisé.' }
    case 'buyTheme':
    case 'equipTheme': {
      const theme = BOARD_THEMES[command.theme]
      if (!theme || !Object.hasOwn(BOARD_THEMES, command.theme)) return unchanged
      const owned = save.boardCollection.owned.includes(command.theme)
      if (command.name === 'buyTheme') {
        if (owned || !canBuy(theme.price)) return unchanged
        save.boardCollection.owned.push(command.theme)
        await pay('theme', theme.price, command.theme)
      } else if (!owned || save.boardCollection.equipped === command.theme) {
        return unchanged
      }
      save.boardCollection.equipped = command.theme
      return { changed: true, audio: command.name === 'buyTheme' ? 'coin' : 'tap' }
    }
    case 'buyTile': {
      if (!Object.hasOwn(TILE_CATALOG, command.tile)) return unchanged
      const tile = TILE_CATALOG[command.tile]
      if (!canBuy(tile.price)) return { changed: false, message: 'Ton solde ne suffit plus.' }
      save.boardTiles.owned[tile.id] = (save.boardTiles.owned[tile.id] ?? 0) + 1
      await pay('tile', tile.price, tile.id)
      return { changed: true, audio: 'coin' }
    }
    case 'equipTile':
      return equipTile(save.boardTiles, command.slot, command.tile)
        ? { changed: true, audio: 'tap' }
        : { changed: false, message: 'Cette dalle ne peut plus être placée ici.' }
    case 'preset':
      save.lineup = makeLineup(save, command.preset)
      return { changed: true, audio: 'tap' }
    case 'equipKing': {
      if (command.id === null) delete save.kingFinishId
      else if (kingFinishes(save).some(piece => piece.id === command.id)) save.kingFinishId = command.id
      else return { changed: false, message: 'Cette finition n’est plus disponible.' }
      return { changed: true, audio: 'tap' }
    }
    case 'slot': {
      const slot = SLOTS.find(([square]) => square === command.square)
      if (!slot || slot[1] === 'k') return unchanged
      const lineup = validLineup(save)
      if (command.id !== null) {
        const isFree = !Object.entries(lineup).some(([square, id]) => square !== command.square && id === command.id)
        if (!isFree || !save.pieces.some(piece => piece.id === command.id && piece.type === slot[1] && piece.status === 'reserve')) return unchanged
      }
      lineup[command.square] = command.id
      save.lineup = lineup
      return { changed: true, audio: 'tap' }
    }
    case 'claim': {
      if (command.day !== dailyRewardDay(now)) return unchanged
      const bonus = dailyRewardForLogin(save, now)
      if (bonus.day !== command.day || bonus.claimed) return unchanged
      save.dailyReward = { ...bonus, claimed: true }
      save.coins += bonus.amount
      save.stats.earned += bonus.amount
      await log('claim', bonus.amount)
      return { changed: true, amount: bonus.amount, audio: 'coin' }
    }
    case 'buy': {
      if (!TYPES.includes(command.type) || (command.variant !== 'bois' && command.variant !== 'plastique')) return unchanged
      const price = cost(command.type, command.variant)
      if (!canBuy(price)) return { changed: false, message: 'Ton solde ne suffit plus.' }
      const piece = newPiece(save, command.type, 'achat', command.variant, now)
      await pay('buy', price, String(piece.id))
      return { changed: true, audio: 'coin' }
    }
    case 'buySet': {
      const price = setPrice(command.variant)
      if (!canBuy(price)) return { changed: false, message: 'Ton solde ne suffit plus.' }
      for (const type of TYPES) {
        for (let index = 0; index < LIMIT[type]; index++) newPiece(save, type, 'achat', command.variant, now)
      }
      await pay('buySet', price, command.variant)
      return { changed: true, audio: 'coin' }
    }
    case 'offer': {
      const visit = merchant(save, now)
      if (visit.visit !== command.visit) return { changed: false, message: 'Le marchand a renouvelé son stock' }
      if (!visit.open) return { changed: false, message: 'Le marchand est parti. Reviens à sa prochaine visite.' }
      const offer = visit.offers.find(offer => offer.index === command.index)
      if (!offer || visit.bought.includes(command.index)) return { changed: false, message: 'Cette offre n’est plus disponible.' }
      if (!canBuy(offer.price)) return { changed: false, message: 'Ton solde ne suffit plus.' }
      save.merchantBought = { visit: visit.visit, idx: [...visit.bought, command.index] }
      const piece = newPiece(save, offer.type, 'marchand', offer.variant, now)
      await pay('offer', offer.price, String(piece.id))
      return { changed: true, audio: 'coin' }
    }
    case 'sell': {
      const piece = save.pieces.find(piece => piece.id === command.id && piece.status === 'reserve')
      if (!piece) return unchanged
      const price = resale(piece.type, piece.variant)
      sellReservePiece(save, piece, price)
      await log('sell', price, String(piece.id))
      return { changed: true, audio: 'coin' }
    }
    case 'marketBuy': {
      const offer = availableNpcOffer(save, command.slot, now)
      if (!offer) return { changed: false, message: 'Cette annonce n’est plus disponible' }
      if (!canBuy(offer.price)) return { changed: false, message: 'Ton solde ne suffit plus.' }
      const piece = newPiece(save, offer.type, 'marketplace', offer.variant, now)
      save.market.purchasedSlots.push(offer.slot)
      await pay('marketBuy', offer.price, String(piece.id))
      return { changed: true, audio: 'coin' }
    }
    case 'marketList': {
      const piece = save.pieces.find(piece => piece.id === command.pieceId && piece.status === 'reserve')
      if (!piece) return { changed: false, message: 'Cette pièce n’est plus disponible.' }
      if (!validAskingPrice(command.price, piece.type)) return { changed: false, message: piece.type === 'k'
        ? `Une finition de roi se vend à partir de ${MIN_KING_PRICE} jetons.` : 'Vérifie le prix demandé.' }
      piece.status = 'listed'
      if (save.kingFinishId === piece.id) delete save.kingFinishId
      save.lineup = save.lineup && validLineup(save)
      save.market.listings.unshift(makeListing(randomId(), piece.id, command.price, now))
      return { changed: true, audio: 'tap' }
    }
    case 'marketWithdraw': {
      const listing = save.market.listings.find(item => item.id === command.listingId)
      const piece = listing && save.pieces.find(item => item.id === listing.pieceId && item.status === 'listed')
      if (!listing || !piece) return unchanged
      piece.status = 'reserve'
      save.market.listings = save.market.listings.filter(item => item.id !== listing.id)
      return { changed: true, audio: 'tap' }
    }
    default:
      return unchanged
  }
}

function inventorySnapshot(save: Save) {
  return new Map(save.pieces.map(piece => [piece.id, { ...piece }]))
}

async function activeTime() {
  const schedule = await db.clandestineScheduler.get(KEY)
  const time = Math.max(Date.now(), schedule?.observedAt ?? 0)
  if (schedule && time !== schedule.observedAt) await db.clandestineScheduler.update(KEY, { observedAt: time })
  return time
}

async function displaceHidden(match: ClandestineActiveMatch, now: number, endedAt?: number) {
  const { changed, removed } = replanHidden(await db.clandestineMatches.toArray(), match, now, endedAt)
  if (changed.length) await db.clandestineMatches.bulkPut(changed)
  if (removed.length) await db.clandestineMatches.bulkDelete(removed)
  const schedule = await db.clandestineScheduler.get(KEY)
  if (!schedule) return
  const gap = MAX_CLANDESTINE_GAP_MS
  const horizonEnd = (schedule.lastGeneratedDay + 1) * CLANDESTINE_DAY
  const starts = [match.startAt, ...changed.map(record => record.startAt)]
  const last = Math.max(...starts.filter(start => start < horizonEnd))
  if (last + gap >= horizonEnd && last + gap > schedule.nextEligibleStartAt) {
    await db.clandestineScheduler.update(KEY, { nextEligibleStartAt: last + gap })
  }
}

async function registerActive(save: Save, command: Extract<Command, { name: 'clandestineActiveRegister' }>, now: number): Promise<Feedback> {
  const { id, minutes } = command
  if (!id || !Number.isInteger(minutes) || minutes < 10 || minutes > 25) return { changed: false, message: 'Choisis un départ dans 10 à 25 minutes.' }
  if (await db.clandestineMatches.get(id) || await db.receipts.get(id)) return { changed: false }
  const schedule = await db.clandestineScheduler.get(KEY)
  const records = await db.clandestineMatches.toArray()
  const reason = activeBlock(save, now, schedule?.activeCooldownUntil ?? 0, records.some(match => isProtectedPassive(match, now)))
  if (reason) return { changed: false, message: reason }
  const match = createActiveMatch(save, id, now, minutes, crypto.getRandomValues(new Uint32Array(8)))
  advanceClandestineMarket(match, now)
  save.clandestineEntry = id
  save.activeRegistrationDay = Math.floor(now / CLANDESTINE_DAY)
  await displaceHidden(match, now)
  await db.clandestineMatches.add(match)
  return { changed: true, audio: 'tap' }
}

async function reservedMutation(id: string, command: Command) {
  const match = await db.clandestineMatches.get(id)
  const fighter = match?.fighter
  if (!fighter) return false
  if (['start', 'preset', 'slot', 'equipKing', 'equipTile'].includes(command.name)) return true
  const pieceId = command.name === 'sell' ? command.id : command.name === 'marketList' ? command.pieceId : undefined
  return pieceId !== undefined && (pieceId === fighter.kingId || Object.values(fighter.lineup).includes(pieceId))
}

async function closeActive(save: Save, match: ClandestineActiveMatch, outcome: 'w' | 'b' | 'draw' | 'void', reason: string, end: number, now: number) {
  match.result = { outcome, reason }
  match.phase = 'settled'
  delete save.clandestineEntry
  await db.clandestineMatches.put(match)
  const schedule = await db.clandestineScheduler.get(KEY)
  if (schedule && outcome !== 'void') {
    applyActiveCooldown(schedule, match, end)
    await db.clandestineScheduler.put(schedule, KEY)
  }
  await displaceHidden(match, now, end)
}

async function receiptWithoutGame(save: Save, match: ClandestineActiveMatch, why: string, at: number, forfeit: boolean) {
  const fighter = match.fighter
  const { bot } = activeOpponent(fighter.elo)
  const previous = save.elo
  if (forfeit) {
    save.elo = eloAfter(previous, bot, 'loss', save.stats.games)
    save.stats.games++
    save.stats.losses++
  }
  const summary: Summary = {
    id: match.id, kind: 'clandestineActive', date: at, result: 'loss', why, bot: bot.name, elo: bot.elo,
    eloBefore: previous, eloAfter: save.elo, dElo: save.elo - previous, me: fighter.side, special: false,
    moves: 0, notation: [], capGain: 0, winGain: 0, clandestineFees: forfeit ? marketFees(match) : 0, coll: 0,
    collGain: 0, malus: 0, malusLoss: 0, plastic: 0, penalty: 0, total: 0, replace: 0, net: 0,
    captures: [], lost: [], consumed: 0, gained: [], reserveNow: reserve(save).length,
  }
  const { id, date, elo, dElo, net, result, kind } = summary
  save.history = [{ id, date, bot: bot.name, elo, dElo, net, result, why, kind }, ...save.history].slice(0, CONFIG.historyLimit)
  save.lastSummary = summary
  await persistReceipt(save, summary, at)
}

async function voidActive(save: Save, match: ClandestineActiveMatch, now: number) {
  const active = save.game?.clandestine
  if (active && save.game?.id === match.id) {
    const restored = new Map(active.inventory.map(piece => [piece.id, piece]))
    save.pieces = [...save.pieces.filter(piece => !restored.has(piece.id)), ...restored.values()]
    save.boardTiles = active.tiles
    save.game = null
  }
  delete save.activeRegistrationDay
  settleClandestineMarket(match, 'void', ACTIVE_INCIDENT, now)
  await closeActive(save, match, 'void', ACTIVE_INCIDENT, now, now)
  await receiptWithoutGame(save, match, ACTIVE_INCIDENT, now, false)
}

async function advanceActive(save: Save, now: number) {
  const match = save.clandestineEntry && await db.clandestineMatches.get(save.clandestineEntry)
  if (!match || !match.fighter || match.phase === 'settled') return false
  const fighter = match.fighter
  let changed = false
  if (match.phase === 'open' && advanceClandestineMarket(match, now)) {
    await db.clandestineMatches.put(match)
    changed = true
  }
  if (match.phase === 'locked' && now >= match.startAt) {
    if (fighter.checkInAt === undefined) {
      const at = match.startAt
      const outcome = activeOutcome(fighter.side, 'loss')
      settleClandestineMarket(match, outcome, FORFEIT_REASON, at)
      await closeActive(save, match, outcome, FORFEIT_REASON, at, now)
      await receiptWithoutGame(save, match, FORFEIT_REASON, at, true)
      return true
    }
    const lineup = validLineup(save, fighter.lineup)
    if (remainingSuspension(save, Date.now()) || save.game || Object.keys(lineup).length !== 15 || equippedKing(save)?.id !== fighter.kingId) {
      await voidActive(save, match, now)
      return true
    }
    const { bot } = activeOpponent(fighter.elo)
    save.game = beginMatch(save, match.id, match.startAt, seededRandom(match.appearanceSeed ?? match.sportSeed), {
      side: fighter.side, bot, seed: match.sportSeed, fees: marketFees(match), theme: fighter.theme, lineup,
    })
    match.phase = 'live'
    await db.clandestineMatches.put(match)
    changed = true
  }
  const game = save.game
  if (match.phase !== 'live' || !game?.clandestine || game.id !== match.id) return changed
  const active = game.clandestine
  const deadline = hourglassDeadline(active.hourglass)
  const botTurn = game.pos.turn !== game.me
  const botDue = botTurn ? activeBotDue(game) : undefined
  if (now >= deadline && (!botTurn || botDue! >= deadline)) {
    const end = timedOut(game, deadline)
    if (!end) throw new Error('Échéance clandestine incohérente.')
    await recordMatch(save, game, ...end, deadline, now)
    return true
  }
  if (botDue !== undefined && now >= botDue && active.botMove) {
    const played = playMove(save, game, active.botMove, botDue)
    if (!played) {
      await voidActive(save, match, now)
    } else if (played.end) {
      await recordMatch(save, game, ...played.end, botDue, now)
    } else {
      const elapsed = timedOut(game, now)
      if (elapsed) await recordMatch(save, game, ...elapsed, hourglassDeadline(active.hourglass), now)
    }
    return true
  }
  return changed
}
