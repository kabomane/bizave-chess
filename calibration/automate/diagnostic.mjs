import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { botLevel, engine, fen, openingGame, seededRandom, startFen, uci } from './chess.mjs'
import { Stockfish } from './stockfish.mjs'

const output = new URL('./results/stockfish/', import.meta.url)
mkdirSync(output, { recursive: true })
const openings = JSON.parse(readFileSync(new URL('./data/openings.json', import.meta.url), 'utf8'))
const cases = [
  ['initiale', startFen, 4],
  ['roques', 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', 3],
  ['finale et prises', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', 4],
  ['prise en passant clouée', 'k3r3/8/8/3pP3/8/8/8/4K3 w - d6 0 1', 3],
  ['promotions', 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', 3],
]

const materialCosts = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 }
function material(position) {
  return position.b.reduce((total, piece) => !piece ? total : total +
    (engine.isW(piece) === (position.turn === 'w') ? 1 : -1) * materialCosts[piece.toLowerCase()], 0)
}

function positions() {
  const suite = []
  for (const index of [0, 2, 8, 20, 34, 54, 65, 72, 75]) {
    const { position } = openingGame(openings[index])
    suite.push({ phase: 'ouverture', fen: fen(position) })
  }
  for (const [index, elo] of [200, 400, 700, 1000, 1300, 1650, 2000].entries()) {
    const file = new URL(`./results/tournoi/${elo}.jsonl`, import.meta.url)
    if (!existsSync(file)) throw new Error(`Le tournoi doit d’abord produire des parties au niveau ${elo}.`)
    const rows = readFileSync(file, 'utf8').trim().split('\n').map(line => JSON.parse(line)).sort((a, b) => a.index - b.index)
    for (const game of rows.filter(row => row.moves.length >= 65).slice(0, 4)) {
      const middle = 24 + index * 2 + game.index % 3
      const late = game.moves.length - 10 - (game.index % 4)
      for (const [phase, ply] of [['milieu', middle], ['tardive', late]]) {
        const { position } = openingGame({ moves: game.moves.slice(0, ply), name: `partie ${elo}-${game.index}` })
        suite.push({ phase, fen: fen(position), source: [elo, game.index, ply] })
      }
    }
  }
  return [...new Map(suite.map(item => [item.fen, item])).values()]
}

const stockfish = new Stockfish(process.argv[2])
try {
  await stockfish.initialize()
  const checks = []
  for (const [name, setup, depth] of cases) {
    const response = await stockfish.request([`position fen ${setup}`, `go perft ${depth}`], line => line.startsWith('Nodes searched:'))
    checks.push({ name, depth, automate: engine.perft(engine.fromFEN(setup), depth), stockfish: Number(response.at(-1).split(':')[1]) })
  }
  writeFileSync(new URL('perft.json', output), JSON.stringify(checks, null, 2) + '\n')
  if (checks.some(check => check.automate !== check.stockfish)) process.exitCode = 2

  await stockfish.request(['setoption name UCI_LimitStrength value false', 'setoption name Skill Level value 20', 'isready'], line => line === 'readyok')
  const suite = positions()
  const results = []
  for (const [index, item] of suite.entries()) {
    const position = engine.fromFEN(item.fen)
    const command = `position fen ${item.fen}`
    const best = await stockfish.search(command, 'nodes 12000')
    const replies = new Map([[best.move, best]])
    const choices = []
    for (let elo = 200; elo <= 2000; elo += 50) {
      const random = seededRandom(Math.imul(index + 1, 0x7c7f41))
      const answer = engine.choose(position, botLevel(elo), { random, maxNodes: 2000 + Math.max(0, elo - 1000) * 10 })
      if (!answer) continue
      const move = uci(answer.move)
      if (!replies.has(move)) replies.set(move, await stockfish.search(command, 'nodes 12000', move))
      choices.push({ elo, move, depth: answer.depth, evaluation: replies.get(move) })
    }
    results.push({ ...item, material: material(position), automate: engine.evaluate(position), best, choices })
    if ((index + 1) % 10 === 0) console.log(`Diagnostics ${index + 1}/${suite.length}`)
  }
  writeFileSync(new URL('positions.json', output), JSON.stringify(results) + '\n')
  console.log(`${checks.length} tests de légalité et ${results.length} positions évaluées par Stockfish`)
} finally { stockfish.close() }
