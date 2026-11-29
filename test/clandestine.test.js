import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'

const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, ws: false, watch: null } })
after(() => vite.close())
const market = await vite.ssrLoadModule('/src/game/clandestine.ts')
const sport = await vite.ssrLoadModule('/src/game/clandestineSport.ts')
const { createClandestineStorage } = await vite.ssrLoadModule('/src/storage/clandestine.ts')
const economy = await vite.ssrLoadModule('/src/game/economy.ts')
const config = await vite.ssrLoadModule('/src/game/config.ts')
const { default: engine } = await vite.ssrLoadModule('/src/chess/engine.js')

test('les départs restent dans leur journée et respectent les écarts à minuit', () => {
  const random = economy.seededRandom(12345)
  let next = 0
  let last
  let total = 0
  for (let day = 1; day <= 1000; day++) {
    const plan = market.planClandestineDay(day, next, random)
    assert.ok(plan.starts.length >= 3 && plan.starts.length <= 9)
    assert.ok(plan.starts[0] >= next)
    for (const start of plan.starts) {
      assert.equal(Math.floor(start / market.CLANDESTINE_DAY), day)
      if (last !== undefined) assert.ok(start - last >= 45 * 60_000)
      last = start
    }
    total += plan.starts.length
    next = plan.nextEligibleStartAt
  }
  assert.ok(Math.abs(total / 1000 - 6) < .15)
})

test('le calendrier ignore les anciens départs à la création et règle les parties déjà enregistrées', async t => {
  const now = Date.parse('2026-11-27T20:26:00Z')
  const day = Math.floor(now / market.CLANDESTINE_DAY)
  const dayPlan = market.planClandestineDay(day, 0, economy.seededRandom(42))
  const upcoming = dayPlan.starts.filter(start => start > now)
  assert.ok(upcoming.length > 0 && upcoming.length < dayPlan.starts.length)
  t.mock.method(crypto, 'getRandomValues', values => values.fill(42))

  for (const resuming of [false, true]) {
    const savedMatches = new Map()
    let schedule = resuming ? { lastGeneratedDay: day - 3, nextEligibleStartAt: 0, observedAt: now - 3 * market.CLANDESTINE_DAY } : undefined
    const matches = {
      toArray: async () => structuredClone([...savedMatches.values()]),
      bulkPut: async updates => { for (const match of updates) savedMatches.set(match.id, match) },
    }
    const scheduler = { get: async () => schedule, put: async saved => { schedule = saved } }
    const { advance } = createClandestineStorage(undefined, matches, scheduler, undefined, 'local')
    const wallet = { coins: 20 }

    if (resuming) {
      const tracked = market.createClandestineMatch(now - 180_000, 'tracked', Uint32Array.of(11, 22, 33, 44, 55, 66, 77, 88))
      tracked.botCount = 0
      tracked.player = { side: 'w', stake: 2, requests: ['initiale'] }
      tracked.totals.w = 2n
      market.advanceClandestineMarket(tracked, tracked.betCloseAt)
      tracked.timeline = { moves: [], elapsed: 1000, outcome: 'w', reason: 'Échec et mat' }
      savedMatches.set(tracked.id, tracked)
    }

    await advance(wallet, now, false)
    assert.deepEqual([...savedMatches.values()].filter(match => match.id !== 'tracked').map(match => match.startAt), upcoming)
    assert.equal(schedule.lastGeneratedDay, day)
    if (resuming) {
      assert.equal(savedMatches.get('tracked').phase, 'settled')
      assert.equal(wallet.coins, 21)
    }
  }
})

test('la reprise attend une position actuelle et réserve la position finale au bilan', async t => {
  const match = market.createClandestineMatch(3_000_000, 'reprise', Uint32Array.of(11, 22, 33, 44, 55, 66, 77, 88))
  match.phase = 'live'
  let now = match.startAt + 499
  t.mock.method(Date, 'now', () => now)
  const db = { transaction: async (_mode, _tables, read) => read() }
  const matches = { get: async () => match }
  const scheduler = { get: async () => undefined }
  const { readFrame } = createClandestineStorage(db, matches, scheduler, undefined, 'local')
  const elapsed = milliseconds => { now = match.startAt + milliseconds }
  const move = (from, to, time) => [market.encodeClandestineMove({ from: engine.parseSq(from), to: engine.parseSq(to), promo: null }), time]

  assert.equal((await readFrame(match.id, -1)).ply, 0)
  elapsed(2000)
  match.pendingMoves = [move('e2', 'e4', 1000)]
  assert.equal(market.publicClandestineMatch(match).liveUntil, match.startAt + 1500)
  assert.equal(await readFrame(match.id, -1), undefined)

  match.pendingMoves.push(move('e7', 'e5', 3000), move('g1', 'f3', 5000))
  const current = await readFrame(match.id, -1)
  assert.equal(current.ply, 1)
  assert.equal(current.last.to, engine.parseSq('e4'))

  match.timeline = { moves: match.pendingMoves, elapsed: 5000, outcome: 'w', reason: 'Échec et mat' }
  elapsed(5000)
  assert.equal(market.publicClandestineMatch(match).liveUntil, now)
  assert.equal(await readFrame(match.id, current.ply), undefined)
  match.phase = 'settled'
  match.viewedDetails = true
  assert.equal((await readFrame(match.id, current.ply)).ply, 3)
})

test('la simulation agrégée rattrape les mises une seule fois, puis fige les frais', () => {
  const start = 3_000_000
  const seeds = Uint32Array.from([11, 22, 33, 44, 55, 66, 77, 88])
  const full = market.createClandestineMatch(start, 'fixture', seeds)
  const resumed = structuredClone(full)
  assert.equal(full.startAt - full.betCloseAt, 120_000)
  assert.ok(full.startAt - full.revealAt >= 600_000 && full.startAt - full.revealAt <= 1_500_000)
  assert.equal(market.publicClandestineMatch(full), undefined)
  assert.equal(market.advanceClandestineMarket(full, full.revealAt - 1), false)
  market.advanceClandestineMarket(full, full.revealAt)
  assert.ok(full.totals.w > 0n && full.totals.b > 0n)
  assert.deepEqual(Object.keys(market.publicClandestineMatch(full)).sort(),
    ['betCloseAt', 'id', 'phase', 'player', 'recap', 'result', 'startAt', 'tier', 'totals'].sort())
  for (let time = full.revealAt; time < full.betCloseAt; time += 21_035) market.advanceClandestineMarket(full, time)
  market.advanceClandestineMarket(full, full.betCloseAt)
  market.advanceClandestineMarket(resumed, start)
  assert.equal(full.events.length, full.botCount)
  assert.deepEqual(full, resumed)
  assert.equal(market.advanceClandestineMarket(resumed, start + 10_000), false)
})

test('les ajouts sur le même camp sont regroupés pour le calcul et l’arrondi des frais', () => {
  const match = market.createClandestineMatch(3_000_000, 'fixture', Uint32Array.of(11, 22, 33, 44, 55, 66, 77, 88))
  market.advanceClandestineMarket(match, match.revealAt)
  match.player = { side: 'w', stake: 2, requests: ['initiale', 'ajout'] }
  match.totals.w += 2n
  market.advanceClandestineMarket(match, match.betCloseAt)
  const recap = market.settleClandestine(match, 'draw', 'fixture', match.startAt)
  assert.equal(recap.stake, 2)
  assert.equal(recap.fee, 1n)
  assert.equal(recap.delta, 1n)
})

test('le règlement vérifie les frais V2 et le mouvement du portefeuille après débit de la mise', () => {
  assert.equal(market.feeCalculator(2000, 10_000n)(1000), 207n)
  assert.equal(market.feeCalculator(3000, 100_000n)(1000), 299n)
  assert.equal(market.feeCalculator(4000, 1_000_000n)(1000), 397n)
  assert.equal(market.feeCalculator(2000, 0n)(1000), 200n)
  assert.equal(market.feeCalculator(2000, 1n)(1000), 201n)
  const fee = market.feeCalculator(3000, 100_000n)
  const match = {
    tieSeed: 20, player: { side: 'w', stake: 2000 }, events: [[0, 0, 'w', 38_000], [1, 0, 'b', 60_000]],
    frozen: { totals: { w: 40_000n, b: 60_000n }, playerFee: fee(2000), botFees: [fee(38_000), fee(60_000)] },
  }
  for (const [outcome, gross, fees, net, delta] of [
    ['w', 5000n, 598n, 2402n, 4402n], ['b', 0n, 598n, -2598n, -598n],
    ['draw', 2000n, 598n, -598n, 1402n], ['void', 2000n, 0n, 0n, 2000n],
  ]) {
    const recap = market.settleClandestine(match, outcome, 'fixture', 1)
    assert.deepEqual([recap.gross, recap.fee, recap.net, recap.delta], [gross, fees, net, delta])
  }
  match.events = []
  match.frozen = { totals: { w: 2000n, b: 0n }, playerFee: 598n, botFees: [] }
  assert.equal(market.settleClandestine(match, 'b', 'fixture', 1).delta, 2000n)
})

test('les coups et leurs échéances sont déterministes et la lecture s’arrête à la position courante', () => {
  const job = { id: 'fixture', sportVersion: market.SPORT_VERSION, elo: { w: 1000, b: 1100 }, sportSeed: 701, timingSeed: 133 }
  const timeline = sport.simulateClandestine(job)
  const progress = []
  assert.deepEqual(sport.simulateClandestine(job, moves => progress.push(moves)), timeline)
  assert.equal(progress[0].length, 1)
  for (const partial of progress) assert.deepEqual(partial, timeline.moves.slice(0, partial.length))
  assert.ok(timeline.moves.length > 1)
  let previous = 0
  timeline.moves.forEach(([, elapsed], index) => {
    assert.ok(elapsed - previous >= 500 && elapsed - previous <= 9500)
    assert.equal(market.releasedMoveCount(timeline.moves, elapsed - 1), index)
    assert.equal(market.releasedMoveCount(timeline.moves, elapsed), index + 1)
    previous = elapsed
  })
  assert.equal(timeline.elapsed, previous)
  assert.equal(sport.clandestinePosition(timeline, timeline.moves[1][1] - 1).ply, 1)
  assert.equal(sport.clandestinePosition(timeline, previous).ply, timeline.moves.length)
})

test('les finitions suivent les pièces et une prise en passant retire la dalle de la case capturée', () => {
  const source = engine.parseSq('e2')
  const captured = engine.parseSq('d5')
  let appearanceSeed = 0
  let opening = sport.clandestinePosition(undefined, 0, appearanceSeed)
  while ((!opening.variants[source] || !opening.tiles[captured]) && appearanceSeed < 10_000) {
    opening = sport.clandestinePosition(undefined, 0, ++appearanceSeed)
  }
  assert.ok(opening.variants[source] && opening.tiles[captured])
  const position = structuredClone(opening.position)
  const moves = ['e2e4', 'a7a6', 'e4e5', 'd7d5', 'e5d6'].map((notation, index) => {
    const from = engine.parseSq(notation.slice(0, 2))
    const to = engine.parseSq(notation.slice(2))
    const move = engine.legal(position).find(move => move.from === from && move.to === to)
    engine.make(position, move)
    return [market.encodeClandestineMove(move), (index + 1) * 1000]
  })
  const timeline = { moves }
  const before = sport.clandestinePosition(timeline, 4999, appearanceSeed)
  const after = sport.clandestinePosition(timeline, 5000, appearanceSeed)
  assert.equal(before.tiles[captured], opening.tiles[captured])
  assert.equal(after.tiles[captured], undefined)
  assert.equal(after.variants[captured], null)
  assert.equal(after.variants[engine.parseSq('d6')], opening.variants[source])
  assert.deepEqual(after.themes, opening.themes)
  assert.equal(after.last.flag, 'e')
})

test('les sets reprennent les prix unitaires et le marchand ferme avant le renouvellement', () => {
  assert.equal(config.setPrice('bois'), 117)
  assert.equal(config.setPrice('plastique'), 30)
  const profile = { seed: 145, merchantBought: { visit: null, idx: [] } }
  const period = config.CONFIG.merchantPeriod
  const closes = new Set()
  for (let index = 0; index < 20; index++) {
    const start = index * period
    const visit = economy.merchant(profile, start)
    assert.equal(visit.open, true)
    assert.equal(visit.offers.filter(offer => offer.type !== 'k').length, 4)
    closes.add(visit.remaining)
    const closed = economy.merchant(profile, start + visit.remaining)
    assert.equal(closed.open, false)
    assert.ok(closed.remaining >= 20 * 60_000 && closed.remaining <= 60 * 60_000)
    assert.deepEqual(closed.offers, [])
    assert.equal(economy.merchant(profile, start + period).visit, visit.visit + 1)
  }
  assert.ok(closes.size > 1)
})
