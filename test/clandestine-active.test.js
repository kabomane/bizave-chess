import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'

const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, ws: false, watch: null } })
after(() => vite.close())
const active = await vite.ssrLoadModule('/src/game/clandestineActive.ts')
const market = await vite.ssrLoadModule('/src/game/clandestine.ts')
const hourglass = await vite.ssrLoadModule('/src/game/hourglass.ts')
const match = await vite.ssrLoadModule('/src/game/match.ts')
const { previewAbandonment } = await vite.ssrLoadModule('/src/game/abandonment.ts')
const config = await vite.ssrLoadModule('/src/game/config.ts')
const { seededRandom } = await vite.ssrLoadModule('/src/game/economy.ts')
const { emptyTileCollection } = await vite.ssrLoadModule('/src/game/boardTiles.ts')
const { startingBoardCollection } = await vite.ssrLoadModule('/src/game/boardThemes.ts')
const { emptyEquipment } = await vite.ssrLoadModule('/src/game/timers.ts')

const seeds = Uint32Array.of(7, 1, 9, 15, 16, 23, 42, 71)
const now = 21000 * market.CLANDESTINE_DAY + 12 * 60 * 60_000
function profile(elo = 1000) {
  return {
    elo, eloPeak: elo, coins: 30, lineup: null, nextId: 16, history: [],
    timers: emptyEquipment(), increments: emptyEquipment(),
    boardTiles: emptyTileCollection(), boardCollection: startingBoardCollection(),
    stats: { games: 0, wins: 0, losses: 0, draws: 0, earned: 0, captures: 0, lost: 0, promos: 0 },
    pieces: config.SLOTS.filter(([, type]) => type !== 'k').map(([, type], i) =>
      ({ id: i + 1, type, status: 'reserve', variant: 'bois' })),
  }
}

test('éligibilité : Elo, jour UTC, cooldown et composition exacte', () => {
  const save = profile(999)
  assert.match(active.activeBlock(save, now, 0, false), /1 000/)
  save.elo = 1000
  assert.equal(active.activeBlock(save, now, now, false), undefined)
  assert.match(active.activeBlock(save, now, now + 1, false), /réglementaire/)
  assert.match(active.activeBlock(save, now, 0, true), /passive/)
  save.activeRegistrationDay = Math.floor(now / market.CLANDESTINE_DAY)
  assert.match(active.activeBlock(save, now, 0, false), /quotidienne/)
  assert.equal(active.activeBlock(save, now + market.CLANDESTINE_DAY, 0, false), undefined)
  save.lineup = match.validLineup(save)
  save.lineup.b2 = save.lineup.a2
  assert.match(active.activeBlock(save, now + market.CLANDESTINE_DAY, 0, false), /14\/15/)
  assert.equal(active.activeOpponent(1199).bot.elo, 1150)
  assert.equal(active.activeOpponent(1200).bot.elo, 1200)
  assert.equal(active.activeOpponent(2400).bot.elo, 2000)
})

test('présence dans les deux dernières minutes et frais du marché commun, sans mise humaine fictive', () => {
  const entry = active.createActiveMatch(profile(), 'active', now, 10, seeds)
  assert.equal(active.canCheckIn(entry, entry.betCloseAt - 1), false)
  market.advanceClandestineMarket(entry, entry.betCloseAt)
  assert.equal(active.canCheckIn(entry, entry.betCloseAt), true)
  assert.equal(active.canCheckIn(entry, entry.startAt - 1), true)
  assert.equal(active.canCheckIn(entry, entry.startAt), false)
  const fees = entry.frozen.botFees.reduce((sum, fee) => sum + fee, 0n)
  assert.ok(entry.totals.w > 0n && entry.totals.b > 0n)
  assert.equal(market.settleClandestineMarket(entry, 'w', 'Mat', now).fees, fees)
  assert.equal(market.settleClandestineMarket(entry, 'draw', 'Pat', now).fees, fees)
  assert.equal(market.settleClandestineMarket(entry, 'void', 'Incident', now).fees, 0n)
  assert.equal(market.settleClandestine(entry, 'w', 'Mat', now), undefined)
})

test('les passives déjà révélées ne bougent pas et un ancien créneau ne réapparaît pas', () => {
  const entry = active.createActiveMatch(profile(), 'active', now, 10, seeds)
  const protectedMatch = market.createClandestineMatch(now + 2 * 60_000, 'revealed', seeds)
  const hidden = market.createClandestineMatch(now + 28 * 60_000, 'hidden', seeds)
  assert.equal(active.isProtectedPassive(protectedMatch, now), true)
  const original = structuredClone(protectedMatch)
  const lead = hidden.startAt - hidden.revealAt
  const result = active.replanHidden([protectedMatch, hidden], entry, now)
  assert.deepEqual(protectedMatch, original)
  assert.deepEqual(result.removed, [])
  assert.equal(result.changed[0].id, hidden.id)
  assert.equal(hidden.startAt - hidden.revealAt, lead)
  assert.ok(hidden.startAt - entry.startAt >= 3_600_000)
  const resumedAt = hidden.revealAt + 5_000
  active.replanHidden([hidden], entry, resumedAt, resumedAt - 1000)
  assert.ok(hidden.revealAt > resumedAt)
})

test('une passive incompatible est déplacée après le prochain créneau si elle tient encore dans sa journée', () => {
  const minute = 60_000
  const entry = active.createActiveMatch(profile(), 'active', now, 10, seeds)
  const displaced = market.createClandestineMatch(now + 30 * minute, 'displaced', seeds)
  const compatible = market.createClandestineMatch(now + 95 * minute, 'compatible', seeds)
  const original = structuredClone(compatible)
  const result = active.replanHidden([displaced, compatible], entry, now)
  assert.deepEqual(result.removed, [])
  assert.deepEqual(result.changed.map(match => match.id), [displaced.id])
  assert.equal(displaced.startAt, compatible.startAt + 60 * minute)
  assert.deepEqual(compatible, original)
})

test('aucune rencontre cachée n’est déplacée hors de sa journée UTC', () => {
  const midnight = 21001 * market.CLANDESTINE_DAY
  const registeredAt = midnight - 70 * 60_000
  const entry = active.createActiveMatch(profile(), 'active', registeredAt, 25, seeds)
  const displaced = market.createClandestineMatch(midnight - 20 * 60_000, 'last', seeds)
  const tomorrow = market.createClandestineMatch(midnight + 75 * 60_000, 'tomorrow', seeds)
  const original = structuredClone(tomorrow)
  const result = active.replanHidden([tomorrow, displaced], entry, registeredAt)
  assert.deepEqual(result.removed, [displaced.id])
  assert.deepEqual(result.changed, [])
  assert.deepEqual(tomorrow, original)
})

test('le cooldown est persistant, borné et jamais raccourci', () => {
  const entry = active.createActiveMatch(profile(), 'active', now, 15, seeds)
  const schedule = { lastGeneratedDay: 21000, nextEligibleStartAt: 0, observedAt: now }
  active.applyActiveCooldown(schedule, entry, now)
  const until = schedule.activeCooldownUntil
  assert.ok(until - now >= 2_700_000 && until - now <= 3_600_000)
  active.applyActiveCooldown(schedule, entry, now + 3_600_000)
  assert.equal(schedule.activeCooldownUntil, until)
  active.applyActiveCooldown(schedule, { ...entry, id: 'previous' }, now - 10_000_000)
  assert.equal(schedule.activeCooldownUntil, until)
})

test('le sablier transfère les millisecondes et le zéro interdit le coup', () => {
  const clock = hourglass.createHourglass(now)
  assert.deepEqual(hourglass.hourglassAt(clock, now + 30_321), { w: 269679, b: 330321 })
  const switched = hourglass.switchHourglass(clock, now + 30_321)
  assert.deepEqual(hourglass.hourglassAt(switched, now + 35_440), { w: 274798, b: 325202 })
  const save = profile()
  const game = match.beginMatch(save, 'active', now, seededRandom(42),
    { side: 'w', bot: config.matchBot(1000), seed: 11, fees: 201, theme: save.boardCollection.equipped, lineup: match.validLineup(save) })
  assert.equal(match.timedOut(game, now + 299999), undefined)
  assert.equal(match.playMove(save, game, { from: 20, to: 52 }, now + 300000), undefined)
  assert.deepEqual(match.timedOut(game, now + 300000), ['loss', 'Temps écoulé'])
  assert.deepEqual(game.clocks, { w: null, b: null })
})

test('la prime active remplace la prime solo ; abandon, nul et défaite restent distincts', () => {
  for (const [result, reason, won, penalty] of [
    ['win', 'Échec et mat', 201, 0], ['draw', 'Pat', 0, 0],
    ['loss', 'Abandon', 0, 101], ['loss', 'Temps écoulé', 0, 0],
  ]) {
    const save = profile()
    save.game = match.beginMatch(save, 'active', now, seededRandom(42),
      { side: 'w', bot: config.matchBot(1000), seed: 11, fees: 201, theme: save.boardCollection.equipped, lineup: match.validLineup(save) })
    const summary = match.settleMatch(save, save.game, result, reason, now + 1)
    assert.equal(summary.winGain, won)
    assert.equal(summary.penalty, penalty)
    assert.equal(summary.total, won - penalty)
    assert.equal(summary.kind, 'clandestineActive')
    assert.equal(summary.timer, undefined)
    assert.equal(save.suspendedUntil, reason === 'Abandon' ? now + 1 + 60_000 : undefined)
    assert.equal(save.pieces.filter(piece => piece.status === 'reserve').length, 15)
  }
})

test('la moitié des frais impairs est arrondie avant le facteur et la dette est conservée', () => {
  const save = profile()
  save.history = [{ why: 'Abandon' }, { why: 'Abandon' }]
  const game = match.beginMatch(save, 'third-resign', now, seededRandom(42),
    { side: 'w', bot: config.matchBot(1000), seed: 11, fees: 101, theme: save.boardCollection.equipped, lineup: match.validLineup(save) })

  const preview = previewAbandonment(save, game)
  const receipt = match.settleMatch(save, game, 'loss', 'Abandon', now)
  assert.deepEqual([preview.count, preview.multiplier, preview.penalty], [3, 6, 306])
  assert.equal(receipt.penalty, 306)
  assert.equal(receipt.total, preview.total)
  assert.equal(save.coins, -276)
  assert.equal(save.coins, preview.balance)
  assert.equal(save.suspendedUntil, now + 6 * 60_000)
  assert.match(active.activeBlock(save, now, 0, false), /Suspension/)
})
