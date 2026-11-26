import assert from 'node:assert/strict'
import test from 'node:test'
import { bounty, collectionRate, cost, isCollection, resale, rollVariant, TYPES } from '../src/game/config.ts'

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
