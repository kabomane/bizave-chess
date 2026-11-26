import assert from 'node:assert/strict'
import test from 'node:test'
import { seededRandom, uci } from '../chess.mjs'
import engine from './engine.js'
import original from '../snapshot/engine.js'
import { botLevel } from '../snapshot/config.ts'
import { capturedSquare, decorationPreference, moveDecorations, preferenceScore } from './preferences.mjs'

const board = (finishes, tiles) => ({ finishes: new Set(finishes.map(engine.parseSq)), tiles: new Map(tiles.map(([square, side]) => [engine.parseSq(square), side])) })
function moveFrom(position, notation) {
  const move = engine.legal(position).find(candidate => uci(candidate) === notation)
  assert.ok(move, `Coup introuvable ${notation}`)
  return move
}

test('prendre une finition ou une pièce sur une dalle donne une préférence', () => {
  const position = engine.fromFEN('4k3/8/8/3p4/8/8/8/3RK3 w - - 0 1')
  const move = moveFrom(position, 'd1d5')
  assert.equal(preferenceScore(position, move, board(['d5'], [])), 1)
  for (const owner of ['w', 'b']) assert.equal(preferenceScore(position, move, board([], [['d5', owner]])), 1)
  assert.equal(preferenceScore(position, move, board(['d5'], [['d5', 'b']])), 2)
})

test('soustraire une pièce finie ou sur une dalle à une capture légale améliore la préférence', () => {
  const position = engine.fromFEN('4k3/8/8/8/6b1/8/8/3RK3 w - - 0 1')
  const hold = moveFrom(position, 'e1f1')
  const rescue = moveFrom(position, 'd1a1')
  const snapshot = structuredClone(position)
  for (const decoration of [board(['d1'], []), board([], [['d1', 'w']]), board([], [['d1', 'b']])]) {
    assert.equal(preferenceScore(position, hold, decoration), -1)
    assert.equal(preferenceScore(position, rescue, decoration), 0)
    assert.equal(decorationPreference(decoration, () => .1)(position, hold, [rescue]), rescue)
    assert.equal(decorationPreference(decoration, () => .5)(position, hold, [rescue]), undefined)
  }
  assert.deepEqual(position, snapshot)
})

test('la prise en passant et le roque préservent la position des finitions et des dalles', () => {
  const position = engine.fromFEN('4k3/8/8/3pP3/8/8/8/4K2R w K d6 0 1')
  const ep = moveFrom(position, 'e5d6')
  assert.equal(engine.sqName(capturedSquare(ep, 'w')), 'd5')
  const after = moveDecorations(board(['e5', 'd5'], [['d5', 'b']]), ep, 'w')
  assert.deepEqual([...after.finishes].map(engine.sqName), ['d6'])
  assert.equal(after.tiles.size, 0)
  const castle = moveFrom(position, 'e1g1')
  assert.deepEqual([...moveDecorations(board(['h1'], []), castle, 'w').finishes].map(engine.sqName), ['f1'])
})

test('le moteur de référence et le candidat sans préférences tirent les mêmes coups', () => {
  const position = engine.fromFEN('r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3')
  const before = structuredClone(position)
  for (let elo = 200; elo <= 2000; elo += 50) {
    const level = botLevel(elo)
    const first = original.choose(position, level, { maxNodes: 1000, random: seededRandom(elo) })
    const second = engine.choose(position, level, { maxNodes: 1000, random: seededRandom(elo) })
    assert.deepEqual(second.move, first.move)
    assert.equal(second.nodes, first.nodes)
    const answer = engine.choose(position, level, { maxNodes: 1000, random: seededRandom(elo), prefer: (_, base, moves) => moves.at(-1) })
    assert.ok(answer.score >= answer.scoreWithoutPreference && answer.score <= answer.scoreWithoutPreference + 12)
    assert.deepEqual(position, before)
  }
})

test('une préférence ne remplace pas un mat choisi par la recherche', () => {
  const position = engine.fromFEN('7k/5K2/6Q1/8/8/8/8/8 w - - 0 1')
  const choice = engine.choose(position, botLevel(2000), { maxNodes: 2000, random: seededRandom(23), prefer: () => assert.fail('Mat remplacé') })
  assert.ok(choice.score > 99000)
})
