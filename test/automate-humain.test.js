import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'
import { automateMove as benchmarkMove } from '../calibration/automate/humain/automate.mjs'
import { CONFIG, eloAfter, matchBot } from '../src/game/config.ts'

const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, ws: false, watch: null } })
after(() => vite.close())
const { default: engine } = await vite.ssrLoadModule('/src/chess/engine.js')
const automate = await vite.ssrLoadModule('/src/chess/automate.ts')
const book = await vite.ssrLoadModule('/src/chess/book.ts')
const sport = await vite.ssrLoadModule('/src/game/clandestineSport.ts')
const market = await vite.ssrLoadModule('/src/game/clandestine.ts')
const { seededRandom } = await vite.ssrLoadModule('/src/game/economy.ts')

const randoms = seed => ({ level: seededRandom(seed), move: seededRandom(seed ^ 1), book: seededRandom(seed ^ 2), cosmetic: seededRandom(seed ^ 3) })
const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const moveCode = move => engine.sqName(move.from) + engine.sqName(move.to) + (move.promo ?? '')

test('le hachage incrémental reste identique au hachage complet', () => {
  const random = seededRandom(5)
  for (const fen of ['rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1']) {
    for (let game = 0; game < 40; game++) {
      const position = engine.fromFEN(fen)
      for (let ply = 0; ply < 60; ply++) {
        const moves = engine.legal(position)
        if (!moves.length) break
        engine.make(position, moves[Math.floor(random() * moves.length)])
        const { h1, h2 } = position
        engine.hash(position)
        assert.deepEqual([position.h1, position.h2], [h1, h2])
      }
    }
  }
  const restored = engine.fromFEN(startFen)
  const move = engine.legal(restored)[0]
  delete restored.h1
  delete restored.h2
  engine.make(restored, move)
  const incremental = [restored.h1, restored.h2]
  engine.hash(restored)
  assert.deepEqual([restored.h1, restored.h2], incremental)
})

test('à seed égale, le coup est identique (solo et clandestines reproductibles)', () => {
  const fen = 'r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 4 20'
  for (const elo of [400, 1200, 2000]) {
    const first = automate.automateMove(engine.fromFEN(fen), elo, randoms(elo))
    automate.automateMove(engine.fromFEN('8/8/8/4k3/8/8/8/R3K3 w - - 0 1'), 1500, randoms(90))
    const second = automate.automateMove(engine.fromFEN(fen), elo, randoms(elo))
    assert.deepEqual(first, second)
  }
})

test('à 2000, roi et dame contre roi se termine par un mat', () => {
  let mates = 0
  for (let seed = 1; seed <= 4; seed++) {
    const position = engine.fromFEN('8/8/8/4k3/8/8/8/3QK3 w - - 0 1')
    const own = randoms(seed), defence = randoms(seed + 100)
    for (let ply = 0; ply < 150; ply++) {
      if (!engine.legal(position).length) { mates += Number(engine.inCheck(position)); break }
      engine.make(position, automate.automateMove(position, 2000, position.turn === 'w' ? own : defence))
    }
  }
  assert.ok(mates >= 3, `${mates}/4 mats`)
})

test('le livre couvre la position initiale et la recherche prend le relais avec une armée incomplète', () => {
  const initial = engine.fromFEN(startFen)
  assert.ok(book.bookCandidates(initial, 400).length > 1)
  assert.ok(book.bookCandidates(initial, 2000).length > 1)
  const incomplete = engine.fromFEN('rnbqkbnr/pppppppp/8/8/8/8/1PPPPPPP/4K3 b kq - 0 1')
  assert.equal(book.bookCandidates(incomplete, 1200), undefined)
  const move = automate.automateMove(incomplete, 1200, randoms(9))
  assert.ok(engine.legal(incomplete).some(candidate => moveCode(candidate) === moveCode(move)))
})

test('le banc et le jeu choisissent les mêmes coups avec leurs préférences et le même livre', () => {
  const fens = [startFen, '4k3/6r1/1r6/8/3Q4/8/8/4K3 w - - 0 1', 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 20']
  const decorations = { finishes: new Set([engine.parseSq('b6'), engine.parseSq('a1')]), tiles: new Map([[engine.parseSq('g7'), 'b'], [engine.parseSq('d4'), 'w']]) }
  for (const fen of fens) for (const elo of [400, 800, 1200, 1600, 2000]) {
    const options = () => ({ ...randoms(elo), cosmetic: () => .1 })
    assert.deepEqual(automate.automateMove(engine.fromFEN(fen), elo, options(), decorations),
      benchmarkMove(engine.fromFEN(fen), elo, options(), decorations))
  }
})

test('les préférences considèrent finitions et dalles des deux camps et écartent une gaffe', () => {
  const position = engine.fromFEN('4k3/6r1/1r6/8/3Q4/8/8/4K3 w - - 0 1')
  const move = (pos, code) => engine.legal(pos).find(candidate => moveCode(candidate) === code)
  const plain = move(position, 'd4g7')
  const decorated = move(position, 'd4b6')
  for (const details of [
    { finishes: new Set([decorated.to]), tiles: new Map() },
    { finishes: new Set(), tiles: new Map([[decorated.to, 'w']]) },
    { finishes: new Set(), tiles: new Map([[decorated.to, 'b']]) },
  ]) {
    assert.equal(automate.decorationPreference(details, () => .1)(position, plain, [decorated]), decorated)
    assert.equal(automate.decorationPreference(details, () => .2)(position, plain, [decorated]), undefined)
  }
  assert.equal(engine.confirmBookPreference(position, plain, move(position, 'd4g4'), 100_000), false)

  const defence = engine.fromFEN('4k3/r7/8/8/8/8/8/R3K3 w - - 0 1')
  const wait = move(defence, 'e1f1'), save = move(defence, 'a1b1')
  for (const details of [
    { finishes: new Set([save.from]), tiles: new Map() },
    { finishes: new Set(), tiles: new Map([[save.from, 'w']]) },
    { finishes: new Set(), tiles: new Map([[save.from, 'b']]) },
  ]) assert.equal(automate.decorationPreference(details, () => .1)(defence, wait, [save]), save)
})

test('le profil avancé approfondit davantage que le profil débutant', () => {
  const fen = 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1'
  const search = elo => engine.choose(engine.fromFEN(fen), automate.automateLevel(elo, seededRandom(elo)),
    { maxNodes: automate.automateBudget(elo), random: seededRandom(elo) })
  assert.ok(search(2000).depth > search(400).depth)
})

test('le tirage normal écarte les bornes de score et la vision courte peut encore rater une réponse', () => {
  const fen = '4k3/6r1/1r6/8/3Q4/8/8/4K3 w - - 0 1'
  const level = { depth: 3, q: 3, temp: 12, rate: 0, margin: 0, time: 0, human: true, blind: 1, natural: 1 }
  const questionable = engine.parseSq('g4')
  const choose = (miss, draws) => engine.choose(engine.fromFEN(fen), { ...level, miss }, {
    maxNodes: 40_000, random: () => draws.shift(), prior: (_, move) => move.to === questionable ? 2000 : 0,
  }).move
  assert.equal(moveCode(choose(0, [.9, .9])), 'd4b6')
  assert.equal(moveCode(choose(1, [.01, .9])), 'd4g4')
})

test('le plancher et le coefficient Elo commun s’appliquent sans recalculer les anciens bilans', () => {
  assert.deepEqual([CONFIG.eloStart, CONFIG.eloFloor, matchBot(100).elo, matchBot(2100).elo], [400, 400, 400, 2000])
  const bot = matchBot(800)
  assert.deepEqual(['win', 'draw', 'loss'].map(result => eloAfter(800, bot, result, CONFIG.placement)), [812, 800, 788])
  assert.deepEqual(['win', 'loss'].map(result => eloAfter(800, bot, result, 0)), [824, 776])
  assert.equal(eloAfter(400, matchBot(400), 'loss', 0), 400)
})

test('les anciennes clandestines sont invisibles et le worker refuse leur simulation', () => {
  const match = market.createClandestineMatch(1000, 'old', Uint32Array.of(1,2,3,4,5,6,7,8))
  match.phase = 'open'
  assert.ok(market.publicClandestineMatch(match))
  for (const version of [1, 2]) {
    const obsolete = { ...match, sportVersion: version }
    assert.equal(market.publicClandestineMatch(obsolete), undefined)
    assert.throws(() => sport.simulateClandestine(obsolete), /Version du moteur clandestin/)
  }
})
