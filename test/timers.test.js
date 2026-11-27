import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'

const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, ws: false, watch: null } })
after(() => vite.close())
const { beginMatch, playMove, readyMatch, settleMatch, timedOut } = await vite.ssrLoadModule('/src/game/match.ts')
const { newPiece } = await vite.ssrLoadModule('/src/game/economy.ts')
const { clockDeadline, effectiveBonus, engageTimer, EQUIPMENT_USES, equipTimeEquipment, INCREMENT_CATALOG,
  normalizeClocks, settleTimer, timeLeft, TIMER_CATALOG } = await vite.ssrLoadModule('/src/game/timers.ts')

function equipment(timerIndex = 4, incrementIndex = 2, timerUses = 50, incrementUses = 50) {
  const { price: timerPrice, ...timer } = TIMER_CATALOG[timerIndex]
  const { price: incrementPrice, ...increment } = INCREMENT_CATALOG[incrementIndex]
  return {
    timers: { equippedId: 1, owned: [{ ...timer, id: 1, purchasePrice: timerPrice, bonusCurveVersion: 1, remainingUses: timerUses }] },
    increments: { equippedId: 2, owned: [{ ...increment, id: 2, purchasePrice: incrementPrice, remainingUses: incrementUses }] },
  }
}

function saveWith(timeEquipment) {
  const save = {
    ...timeEquipment, coins: 0, nextId: 3, elo: 900, eloPeak: 900, pieces: [], lineup: null, history: [],
    boardCollection: { equipped: 'paper' }, boardTiles: { equipped: {} },
    stats: { games: 0, wins: 0, draws: 0, losses: 0, earned: 0, captures: 0, lost: 0, promos: 0 },
  }
  for (const type of 'rnbqbnrpppppppp') newPiece(save, type, 'départ', 'bois', 0)
  return save
}

const square = name => name.charCodeAt(0) - 97 + (Number(name[1]) - 1) * 16
const move = (from, to) => ({ from: square(from), to: square(to) })

test('les prix, durées et 42 bonus du catalogue suivent le barème validé', () => {
  assert.equal(EQUIPMENT_USES, 50)
  assert.deepEqual(TIMER_CATALOG.map(({ durationMs, price, bonusPercent }) => [durationMs / 60_000, price, bonusPercent]), [
    [20, 750, 75], [15, 900, 90], [10, 1250, 125], [5, 1800, 180], [3, 2500, 250], [1, 4000, 400],
  ])
  assert.deepEqual(INCREMENT_CATALOG.map(({ incrementMs, price }) => [incrementMs / 1000, price]), [
    [1, 100], [2, 125], [3, 150], [5, 200], [10, 275], [15, 350],
  ])
  const increments = [0, ...INCREMENT_CATALOG.map(item => item.incrementMs)]
  assert.deepEqual(TIMER_CATALOG.map(timer => increments.map(value => effectiveBonus({ ...timer, bonusCurveVersion: 1 }, value))), [
    [75, 73, 72, 70, 67, 58, 50], [90, 88, 86, 84, 80, 71, 63], [125, 120, 116, 111, 102, 85, 75],
    [180, 173, 165, 158, 143, 113, 90], [250, 227, 203, 180, 165, 129, 104], [400, 350, 300, 250, 203, 151, 118],
  ])
  const reference = TIMER_CATALOG.map(timer => {
    const bonus = Math.round(50 * timer.bonusPercent / 100)
    return [timer.price / 50, bonus, Math.ceil(timer.price / bonus), 25 * bonus - timer.price]
  })
  assert.deepEqual(reference, [[15, 38, 20, 200], [18, 45, 20, 225], [25, 63, 20, 325],
    [36, 90, 20, 450], [50, 125, 20, 625], [80, 200, 20, 1000]])
})

test('l’équipement exige un chrono valide et chaque objet s’épuise séparément', () => {
  const owned = equipment(4, 1, 1, 2)
  const alternative = { ...owned.timers.owned[0], id: 3, remainingUses: 50 }
  owned.timers.owned.push(alternative)
  assert.equal(equipTimeEquipment(owned, 'timers', 3), true)
  assert.equal(owned.increments.equippedId, 2)
  assert.equal(equipTimeEquipment(owned, 'timers', null), true)
  assert.equal(equipTimeEquipment(owned, 'increments', 2), false)
  assert.equal(engageTimer(owned), null)
  assert.equal(owned.increments.owned.length, 1)
  assert.equal(equipTimeEquipment(owned, 'timers', 99), false)
  assert.equal(equipTimeEquipment(owned, 'timers', 1), true)
  assert.equal(equipTimeEquipment(owned, 'increments', 2), true)
  const timer = engageTimer(owned)
  assert.equal(owned.timers.owned[0].remainingUses, 0)
  assert.equal(engageTimer(owned), null)
  assert.equal(equipTimeEquipment(owned, 'timers', 1), false)
  const receipt = settleTimer(owned, timer, 'win', 100, false)
  assert.deepEqual([receipt.bonus, receipt.destroyed, receipt.increment.destroyed, receipt.increment.usageCost], [203, true, false, 2.5])
  assert.deepEqual(owned.timers.owned.map(item => item.id), [3])
  assert.equal(owned.timers.equippedId, undefined)
  assert.equal(owned.increments.equippedId, undefined)
  assert.equal(owned.increments.owned[0].remainingUses, 1)
  equipTimeEquipment(owned, 'timers', 3)
  equipTimeEquipment(owned, 'increments', 2)
  const draw = settleTimer(owned, engageTimer(owned), 'draw', 100, false)
  assert.equal(draw.bonus, 0)
  assert.equal(draw.increment.destroyed, true)
  assert.equal(owned.timers.equippedId, 3)
  assert.equal(owned.timers.owned[0].remainingUses, 49)
  assert.deepEqual(owned.increments, { owned: [] })
})

test('en solo le chrono blanc attend la fin de l’intro et reste arrêté pendant le tour adverse', () => {
  const save = saveWith(equipment())
  const game = beginMatch(save, 'solo-white', 0, () => .25)
  const clock = game.clocks.w
  assert.equal(game.clocks.b, null)
  assert.equal(clockDeadline(clock), null)
  assert.equal(timedOut(game, 1_000_000), undefined)
  readyMatch(game, 1000)
  assert.equal(clockDeadline(clock), 181_000)
  assert.equal(playMove(save, game, move('e2', 'e5'), 5000), undefined)
  assert.equal(timeLeft(clock, 5000), 176_000)
  assert.ok(playMove(save, game, move('e2', 'e4'), 11_000))
  assert.equal(clock.remainingMs, 173_000)
  assert.equal(clockDeadline(clock), null)
  assert.equal(timeLeft(clock, 200_000), 173_000)
  const restored = structuredClone(game)
  assert.ok(playMove(save, restored, move('e7', 'e5'), 200_000))
  const resumedClock = restored.clocks.w
  assert.equal(resumedClock.runningSince, 200_000)
  assert.equal(timeLeft(resumedClock, 190_000), 173_000)
  assert.equal(timedOut(restored, 372_999), undefined)
  assert.equal(playMove(save, restored, move('g1', 'f3'), 373_000), undefined)
  assert.deepEqual(timedOut(restored, 373_000), ['loss', 'Temps écoulé'])
  const receipt = settleMatch(save, restored, ...timedOut(restored, 373_000), 373_000)
  assert.deepEqual([receipt.penalty, receipt.timer.expired, receipt.timer.bonus, receipt.timer.remainingUses], [0, true, 0, 49])
  assert.equal(receipt.eloAfter < receipt.eloBefore, true)
  assert.deepEqual([resumedClock.remainingMs, resumedClock.runningSince], [0, null])
  assert.equal(save.timers.owned[0].remainingUses, 49)
  assert.equal(save.increments.owned[0].remainingUses, 49)
})

test('les horloges restent indépendantes pour chaque combinaison de couleurs', () => {
  for (const whiteEquipped of [false, true]) {
    for (const blackEquipped of [false, true]) {
      const white = equipment(0, 4)
      const black = equipment(5, 0)
      const save = saveWith({ timers: { owned: [] }, increments: { owned: [] } })
      const game = beginMatch(save, 'combined', 0, () => .75)
      game.clocks = { w: whiteEquipped ? engageTimer(white) : null, b: blackEquipped ? engageTimer(black) : null }
      readyMatch(game, 1_000)
      assert.equal(game.clocks.w?.runningSince ?? null, whiteEquipped ? 1_000 : null)
      assert.equal(game.clocks.b?.runningSince ?? null, null)
      assert.ok(playMove(save, game, move('e2', 'e4'), 2_000))
      assert.equal(game.clocks.w?.remainingMs ?? null, whiteEquipped ? 1_209_000 : null)
      assert.equal(game.clocks.w?.runningSince ?? null, null)
      assert.equal(game.clocks.b?.runningSince ?? null, blackEquipped ? 2_000 : null)
      assert.deepEqual(timedOut(game, 62_000), blackEquipped ? ['loss', 'Temps écoulé'] : undefined)
      assert.ok(playMove(save, game, move('e7', 'e5'), 61_999))
      assert.equal(game.clocks.b?.remainingMs ?? null, blackEquipped ? 1001 : null)
      assert.deepEqual(timedOut(game, 61_999 + 1_209_000), whiteEquipped ? ['win', 'Temps écoulé'] : undefined)
      assert.equal(white.timers.owned[0].remainingUses, whiteEquipped ? 49 : 50)
      assert.equal(black.timers.owned[0].remainingUses, blackEquipped ? 49 : 50)
      if (whiteEquipped && blackEquipped) {
        assert.equal(settleTimer(white, game.clocks.w, 'loss', 100, true).bonus, 0)
        assert.equal(settleTimer(black, game.clocks.b, 'win', 100, false).bonus, 350)
      }
    }
  }
})

test('le coup de mat accepté juste avant la limite crédite son incrément et arrête les deux horloges', () => {
  const save = saveWith(equipment(5, 0))
  const game = beginMatch(save, 'last-second', 0, () => .75)
  assert.equal(game.clocks.w, null)
  readyMatch(game, 0)
  assert.equal(game.clocks.b.runningSince, null)
  assert.ok(playMove(save, game, move('f2', 'f3'), 1_000))
  assert.ok(playMove(save, game, move('e7', 'e5'), 2_000))
  assert.ok(playMove(save, game, move('g2', 'g4'), 3_000))
  game.clocks.w = engageTimer(equipment())
  const deadline = clockDeadline(game.clocks.b)
  assert.equal(playMove(save, game, move('d8', 'h4'), deadline), undefined)
  const played = playMove(save, game, move('d8', 'h4'), deadline - 1)
  assert.deepEqual(played.end, ['win', 'Échec et mat'])
  assert.equal(game.clocks.b.remainingMs, 1001)
  assert.equal(game.clocks.b.runningSince, null)
  assert.equal(game.clocks.w.runningSince, null)
  const receipt = settleMatch(save, game, ...played.end, deadline - 1)
  assert.equal(receipt.timer.bonus, 98)
})

function sampleReceipt({ result = 'win', why = 'Échec et mat', tiles, extra, increment = false } = {}) {
  const owned = equipment(4, 1)
  if (!increment) equipTimeEquipment(owned, 'increments', null)
  const save = saveWith(owned)
  if (extra) {
    save.lineup = { d1: newPiece(save, 'q', 'achat', 'patine', 0).id, c1: newPiece(save, 'b', 'achat', 'verre', 0).id }
    const king = newPiece(save, 'k', 'marchand', 'noyer', 0)
    king.kingStreak = 4
    save.kingFinishId = king.id
  }
  const game = beginMatch(save, 'sample', 0, () => .25)
  game.captures = [{ t: 'q', v: 'patine' }, { t: 'r', v: 'bois' }, { t: 'r', v: 'bois' }]
  game.plastic = 12
  game.lost = [{ t: 'q', v: 'bois', w: 21 }]
  game.transformedValue = 2
  game.tiles = tiles
  const receipt = settleMatch(save, game, result, why, 1000)
  assert.equal(save.coins, receipt.total)
  assert.equal(save.stats.earned, receipt.total)
  return receipt
}

test('le bonus porte sur le règlement après malus, avant amortissement et pertes', () => {
  const sample = sampleReceipt()
  assert.deepEqual([sample.capGain, sample.winGain, sample.malusLoss, sample.timer.bonus, sample.total, sample.net], [37, 28, 16, 123, 172, 99])
  const tiles = { board: {}, bonuses: 100, penalties: 30, destroyed: 0, lostValue: 0 }
  const rich = sampleReceipt({ extra: true, tiles })
  assert.deepEqual([rich.collGain, rich.kingFinish.bonus, rich.timer.bonus, rich.total], [15, 12, 365, 511])
  for (const total of [0, -10]) {
    const negative = sampleReceipt({ tiles: { ...tiles, bonuses: 0, penalties: 49 - total } })
    assert.deepEqual([negative.total, negative.timer.bonus], [total, 0])
  }
  for (const result of ['loss', 'draw']) {
    const other = sampleReceipt({ result })
    assert.ok(other.total > 0)
    assert.equal(other.timer.bonus, 0)
  }
  const abandoned = sampleReceipt({ result: 'loss', why: 'Abandon', increment: true })
  assert.equal(abandoned.timer.bonus, 0)
  assert.equal(abandoned.penalty, 28)
  assert.equal(abandoned.net, abandoned.total - 23 - 50 - 2.5)
})

test('la normalisation préserve les anciennes parties et les snapshots partiels', () => {
  assert.deepEqual(normalizeClocks(), { w: null, b: null })
  const timer = engageTimer(equipment())
  const { increment, effectiveBonusPercent, ...old } = timer
  assert.ok(increment && effectiveBonusPercent !== old.bonusPercent)
  assert.deepEqual(normalizeClocks({ b: old }), { w: null, b: { ...old, effectiveBonusPercent: old.bonusPercent, increment: null } })
})
