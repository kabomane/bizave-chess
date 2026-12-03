import 'fake-indexeddb/auto'
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import Dexie from 'dexie'
import { createServer } from 'vite'

const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, ws: false, watch: null } })
const storage = await vite.ssrLoadModule('/src/storage/database.ts')
const match = await vite.ssrLoadModule('/src/game/match.ts')
const { hourglassDeadline } = await vite.ssrLoadModule('/src/game/hourglass.ts')
const { CLANDESTINE_DAY, createClandestineMatch } = await vite.ssrLoadModule('/src/game/clandestine.ts')
const { default: engine } = await vite.ssrLoadModule('/src/chess/engine.js')
const minute = 60_000
const seeds = Uint32Array.of(7, 1, 9, 15, 16, 23, 42, 71)
await storage.initialize()
const db = await new Dexie('chess-project').open()
const records = db.table('clandestineMatches')

after(async () => {
  db.close()
  await vite.close()
})

async function prepareDay(t, day) {
  const start = day * CLANDESTINE_DAY + 12 * 60 * minute
  const clock = t.mock.method(Date, 'now', () => start)
  await storage.commit({ name: 'resetSave' })
  await db.table('profile').update('local', { elo: 1100, eloPeak: 1100, coins: 300 })
  await db.table('clandestineScheduler').put({ lastGeneratedDay: day, nextEligibleStartAt: 0, observedAt: start }, 'local')
  return at => { clock.mock.mockImplementation(() => at) }
}

async function register(id) {
  assert.equal((await storage.commit({ name: 'clandestineActiveRegister', id, minutes: 10 })).changed, true)
  return records.get(id)
}

async function checkIn(id) {
  assert.equal((await storage.commit({ name: 'clandestineActiveCheckIn', id })).changed, true)
}

test('acheter une pièce moins chère laisse les quinze pièces d’origine engagées au départ', async t => {
  const setTime = await prepareDay(t, 21000)
  const entry = await register('reserved-army')
  const reserved = Object.values(entry.fighter.lineup).sort((a, b) => a - b)
  assert.equal((await storage.commit({ name: 'start', id: 'solo' })).changed, false)
  assert.equal((await storage.commit({ name: 'sell', id: reserved[0] })).changed, false)
  assert.equal((await storage.commit({ name: 'buy', type: 'p', variant: 'plastique' })).changed, true)
  const shoppingSave = await storage.readSave()
  assert.notDeepEqual(match.validLineup(shoppingSave), entry.fighter.lineup)
  const bought = shoppingSave.pieces.find(piece => piece.variant === 'plastique')
  setTime(entry.startAt - 1)
  await checkIn(entry.id)

  setTime(entry.startAt)
  await storage.synchronizeClandestine()
  const live = await storage.readSave()
  assert.equal(live.game.id, entry.id)
  assert.deepEqual(live.pieces.filter(piece => piece.status === 'engaged').map(piece => piece.id), reserved)
  assert.equal(live.pieces.find(piece => piece.id === bought.id).status, 'reserve')
  assert.deepEqual(live.game.clocks, { w: null, b: null })
})

test('la reprise règle le timeout avant de révéler une passive compatible à son heure', async t => {
  const setTime = await prepareDay(t, 21001)
  const entry = await register('resumed-active')
  setTime(entry.betCloseAt)
  await checkIn(entry.id)
  setTime(entry.startAt)
  await storage.synchronizeClandestine()
  let game = (await storage.readSave()).game
  if (game.me === 'b') {
    const due = match.activeBotDue(game)
    const move = engine.legal(game.pos)[0]
    await storage.commit({ name: 'activeBotPlan', id: game.id, ply: 0, move })
    setTime(due)
    await storage.synchronizeClandestine()
    game = (await storage.readSave()).game
  }
  assert.equal(game.pos.turn, game.me)
  const deadline = hourglassDeadline(game.clandestine.hourglass)
  const passive = createClandestineMatch(deadline + 120 * minute, 'compatible-passive', seeds)
  const blocked = createClandestineMatch(deadline + 9 * minute, 'blocked-passive', seeds)
  blocked.revealAt = deadline - minute
  await records.bulkAdd([passive, blocked])
  const reopenedAt = passive.revealAt + 1
  setTime(reopenedAt)

  const resumedReceipt = await storage.initialize()
  await storage.synchronizeClandestine()
  assert.equal(resumedReceipt?.date, deadline)
  assert.equal(resumedReceipt?.why, 'Temps écoulé')
  assert.equal((await storage.readSave()).game, null)
  const opened = await records.get(passive.id)
  assert.equal(opened.phase, 'open')
  assert.equal(opened.revealAt, passive.revealAt)
  assert.equal(opened.startAt, passive.startAt)
  const moved = await records.get(blocked.id)
  assert.equal(moved.phase, 'hidden')
  assert.ok(moved.revealAt > reopenedAt)
})

test('sans présence, le forfait est réglé au départ, avec armée et quota conservés', async t => {
  const setTime = await prepareDay(t, 21002)
  const entry = await register('no-show')
  const reserved = await storage.readSave()
  setTime(entry.betCloseAt - 1)
  assert.equal((await storage.commit({ name: 'clandestineActiveCheckIn', id: entry.id })).changed, false)
  assert.equal((await records.get(entry.id)).fighter.checkInAt, undefined)

  setTime(entry.betCloseAt)
  await storage.synchronizeClandestine()
  assert.equal((await records.get(entry.id)).phase, 'locked')
  assert.equal(await storage.readReceipt(entry.id), undefined)

  setTime(entry.startAt)
  await storage.commit({ name: 'clandestineActiveCheckIn', id: entry.id })
  const receipt = await storage.readReceipt(entry.id)
  const settled = await storage.readSave()
  assert.equal(receipt.why, 'Forfait · retard')
  assert.equal(receipt.date, entry.startAt)
  assert.equal(receipt.total, 0)
  assert.ok(settled.elo < reserved.elo)
  assert.deepEqual(settled.pieces, reserved.pieces)
  assert.equal(settled.activeRegistrationDay, reserved.activeRegistrationDay)
  assert.equal(settled.clandestineEntry, undefined)
})
