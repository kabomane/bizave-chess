import assert from 'node:assert/strict'
import test from 'node:test'
import engine from '../src/chess/engine.js'

const initial = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const kiwipete = 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1'

test('génère les arbres de coups légaux des deux positions de référence', () => {
  assert.equal(engine.perft(engine.fromFEN(initial), 3), 8902)
  assert.equal(engine.perft(engine.fromFEN(kiwipete), 3), 97862)
})

test('la répétition tient compte des prises en passant réellement possibles', () => {
  const positions = [
    ['k3r3/8/8/3pP3/8/8/8/4K3', false], // Le pion blanc est cloué sur la colonne e.
    ['k7/8/8/3pP3/8/8/8/4K3', true],
  ]
  for (const [board, canCapture] of positions) {
    const position = engine.fromFEN(board + ' w - d6 0 1')
    assert.equal(engine.legal(position).some(move => move.flag === 'e'), canCapture)
    const sameWithoutEnPassant = engine.key(position) === engine.key(engine.fromFEN(board + ' w - - 0 1'))
    assert.equal(sameWithoutEnPassant, !canCapture)
  }
})

test('propose les quatre promotions et limite le roque aux tours effectivement en jeu', () => {
  const promotion = engine.fromFEN('4k3/P7/8/8/8/8/8/4K3 w - - 0 1')
  const moves = engine.legal(promotion).filter(move => move.from === engine.parseSq('a7'))
  assert.deepEqual(moves.map(move => move.promo).sort(), ['b', 'n', 'q', 'r'])
  const incomplete = engine.fromFEN('4k3/8/8/8/8/8/8/4K2R w KQ - 0 1')
  const castling = engine.legal(incomplete).filter(move => move.flag === 'k' || move.flag === 'q')
  assert.deepEqual(castling.map(move => engine.sqName(move.to)), ['g1'])
})
