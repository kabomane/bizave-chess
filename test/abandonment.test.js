import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'

const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, ws: false, watch: null } })
after(() => vite.close())
const { abandonmentStreak, remainingSuspension } = await vite.ssrLoadModule('/src/game/abandonment.ts')
const { formatSuspension } = await vite.ssrLoadModule('/src/ui/matchSuspension.ts')
const { ACTIVE_INCIDENT, FORFEIT_REASON } = await vite.ssrLoadModule('/src/game/clandestineActive.ts')

test('la récidive suit la factorielle jusqu’au dixième abandon', () => {
  const factors = [1, 2, 6, 24, 120, 720, 5_040, 40_320, 362_880, 3_628_800]
  const history = []
  for (const [index, multiplier] of factors.entries()) {
    assert.deepEqual(abandonmentStreak(history), { count: index + 1, multiplier, durationMs: multiplier * 60_000 })
    history.unshift({ id: String(index), why: 'Abandon' })
  }
  assert.equal(abandonmentStreak(history).multiplier, 3_628_800)
  assert.equal(abandonmentStreak(history).durationMs, 217_728_000_000)
  assert.equal(formatSuspension(abandonmentStreak(history).durationMs), '2\u202f520 j')
})

test('une partie jouée termine la série et une rencontre non jouée est ignorée', () => {
  const history = [
    { why: ACTIVE_INCIDENT, kind: 'clandestineActive' },
    { id: 'ongoing', why: 'Abandon' },
    { why: FORFEIT_REASON, kind: 'clandestineActive' },
    { why: 'Abandon', kind: 'clandestineActive' },
    { why: 'Temps écoulé' },
    { why: 'Abandon' },
  ]
  assert.equal(abandonmentStreak(history, 'ongoing').multiplier, 2)
  assert.equal(abandonmentStreak(history.slice(4)).multiplier, 1)
  for (const result of ['win', 'draw', 'loss']) {
    assert.equal(abandonmentStreak([{ why: 'Partie terminée', result }, ...history]).multiplier, 1)
  }
})

test('le minuteur est calculé depuis l’échéance et arrondi pendant la dernière seconde', () => {
  assert.equal(remainingSuspension({}, 1), 0)
  const profile = { suspendedUntil: 180_000 }
  assert.equal(remainingSuspension(profile, 180_000), 0)
  assert.equal(formatSuspension(remainingSuspension(profile, 179_999)), '1 s')
  assert.equal(formatSuspension(remainingSuspension(profile, 60_001)), '2 min')
  assert.equal(formatSuspension(75_001), '1 min 16 s')
  assert.equal(formatSuspension(3.5 * 86_400_000), '3 j 12 h')
})
