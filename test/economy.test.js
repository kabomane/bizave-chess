import assert from 'node:assert/strict'
import test from 'node:test'
import { bounty, collectionRate, cost, isCollection, resale, rollVariant, TYPES } from '../src/game/config.ts'
import { dailyRewardForLogin } from '../src/game/dailyReward.ts'

test('le bonus quotidien respecte les cinq barèmes et atteint les bornes des tranches', () => {
  const now = new Date(2026, 10, 28, 12).getTime()
  const ranges = [[100, 199], [200, 299], [300, 499], [500, 899], [900, 1000]]
  const odds = [[67, 22, 7, 3, 1], [59, 24, 10, 4, 3], [49, 26, 13, 6, 6], [41, 26, 15, 8, 10], [33, 25, 16, 11, 15]]
  const yesterday = dailyRewardForLogin({}, new Date(2026, 10, 27, 12).getTime(), () => 0)
  for (let streak = 1; streak <= 6; streak++) {
    const profile = streak === 1 ? {} : { dailyReward: { ...yesterday, streak: streak - 1 } }
    const expected = odds[Math.min(streak, 5) - 1]
    let roll = 0
    for (const [band, count] of expected.entries()) {
      for (let index = 0; index < count; index++, roll++) {
        for (const [position, bound] of [[0, 0], [.999999, 1]]) {
          const draws = [(roll + .5) / 100, position]
          const reward = dailyRewardForLogin(profile, now, () => draws.shift())
          assert.equal(reward.amount, ranges[band][bound])
          assert.equal(reward.streak, streak)
        }
      }
    }
  }
})

test('la connexion avance sans réclamation, garde le tirage du jour et repart après une absence', () => {
  const login = (profile, date) => dailyRewardForLogin(profile, new Date(2026, 9, date, 12).getTime(), () => 0)
  const first = login({}, 24)
  const second = login({ dailyReward: first }, 25)
  assert.equal(second.streak, 2)
  assert.equal(second.claimed, false)
  assert.equal(login({ dailyReward: second }, 25), second)
  assert.equal(login({ dailyReward: second }, 24), second)
  assert.equal(login({ dailyReward: second }, 27).streak, 1)
  assert.equal(login({ lastDaily: '2026-10-24' }, 24).claimed, true)
})

test('chaque pièce en plastique vaut 2 jetons et donne 1 jeton à la revente ou à la capture', () => {
  for (const type of TYPES) {
    assert.equal(cost(type, 'plastique'), 2)
    assert.equal(resale(type, 'plastique'), 1)
    assert.equal(bounty(type, 'plastique'), 1)
    assert.equal(collectionRate(type, 'plastique'), 0)
  }
  assert.equal(cost('k', 'plastique'), 0)
  assert.equal(bounty('q', 'or'), 45)
})

test('les finitions de collection ont les profils de survie validés', () => {
  const types = ['p', 'n', 'b', 'r', 'q']
  const rates = {
    noyer: [1, 2, 2, 4, 7],
    marquete: [4, 3, 3, 3, 4],
    rouille: [5, 9, 9, 7, 11],
    verre: [2, 5, 5, 13, 24],
    patine: [9, 16, 16, 12, 18],
    irise: [3, 8, 8, 18, 32],
    diamant: [18, 38, 38, 60, 100],
    'diamant-poli': [15, 30, 30, 50, 80],
  }
  for (const [variant, expected] of Object.entries(rates)) {
    assert.ok(isCollection(variant))
    assert.deepEqual(types.map(type => collectionRate(type, variant)), expected)
  }
  assert.equal(cost('q', 'noyer'), 34)
  assert.equal(cost('q', 'marquete'), 41)
  assert.equal(cost('q', 'patine'), 81)
  assert.equal(cost('q', 'irise'), 81)
  assert.equal(bounty('q', 'diamant-poli'), 90)
})

test('les cinq nouvelles variantes peuvent sortir et le diamant poli reste le plus rare', () => {
  const frequency = new Map()
  for (let index = 0; index < 1_000; index++) {
    const variant = rollVariant(() => (index + .5) / 1_000)
    frequency.set(variant, (frequency.get(variant) ?? 0) + 1)
  }
  for (const variant of ['noyer', 'marquete', 'patine', 'irise', 'diamant-poli']) {
    assert.ok(frequency.has(variant))
  }
  assert.equal(frequency.get('diamant-poli'), 5)
  assert.ok(frequency.get('diamant-poli') < frequency.get('diamant'))
})
