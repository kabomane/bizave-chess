// node --test calibration/automate/humain/verifier.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { seededRandom, startFen } from '../chess.mjs'
import engine from './engine.js'
import { automateMove } from './automate.mjs'
import { decorationPreference } from './preferences.mjs'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
const randoms = seed => ({ level: seededRandom(seed), move: seededRandom(seed ^ 1), book: seededRandom(seed ^ 2), cosmetic: seededRandom(seed ^ 3) })

test('le banc utilise exactement le moteur, la table et le livre du jeu', () => {
  assert.equal(read('./engine.js'), read('../../../src/chess/engine.js'))
  assert.deepEqual(JSON.parse(read('./niveaux.json')), JSON.parse(read('../../../src/chess/niveaux.json')))
  assert.deepEqual(JSON.parse(read('./data/livre.json')), JSON.parse(read('../../../src/chess/livre.json')))
})

test('les préférences de finitions et de dalles restent actives avec le profil humain', () => {
  // Deux prises sans risque de la dame (b6, g7) ; seule la tour noire de b6 est une finition.
  const fen = '4k3/6r1/1r6/8/3Q4/8/8/4K3 w - - 0 1'
  const position = engine.fromFEN(fen)
  const decorations = { finishes: new Set([engine.parseSq('b6')]), tiles: new Map() }
  const prefer = decorationPreference(decorations, () => .1)
  const legal = engine.legal(position)
  const plain = legal.find(move => engine.sqName(move.to) === 'g7' && move.captured)
  const finish = legal.find(move => engine.sqName(move.to) === 'b6' && move.captured)
  assert.equal(prefer(position, plain, [finish]), finish)
  const count = decorated => {
    let taken = 0
    for (let seed = 1; seed <= 30; seed++) {
      const move = automateMove(engine.fromFEN(fen), 1600, { ...randoms(seed), cosmetic: () => .1 }, decorated ? decorations : undefined)
      taken += Number(engine.sqName(move.to) === 'b6')
    }
    return taken
  }
  const without = count(false), withFinish = count(true)
  assert.ok(withFinish >= without + 3, `finition prise ${withFinish}/30 contre ${without}/30 sans décoration`)
})

test('à graine égale, une partie complète est identique', () => {
  const play = () => {
    const position = engine.fromFEN(startFen), moves = []
    const random = { w: randoms(1), b: randoms(2) }
    for (let ply = 0; ply < 40 && engine.legal(position).length; ply++) {
      const move = automateMove(position, position.turn === 'w' ? 900 : 1500, random[position.turn])
      moves.push(move.from * 128 + move.to)
      engine.make(position, move)
    }
    return moves
  }
  assert.deepEqual(play(), play())
})
