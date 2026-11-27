import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { ending, openingGame, recordPosition, seededRandom, uci } from '../chess.mjs'
import { Stockfish } from '../stockfish.mjs'
import engine from './engine.js'
import { automateMove, fromLichess, useTables } from './automate.mjs'

const { values } = parseArgs({ options: {
  lc0: { type: 'string' }, maia: { type: 'string' }, stockfish: { type: 'string' },
  games: { type: 'string', default: '40' }, workers: { type: 'string', default: '1' },
  table: { type: 'string' }, out: { type: 'string', default: 'ancrage.json' },
  levels: { type: 'string', default: '1400,1700,2000' },
  'stockfish-nodes': { type: 'string' },
} })
if (values.table) useTables({ points: JSON.parse(readFileSync(values.table, 'utf8')).points })
const gameCount = Number(values.games)
const workerCount = Number(values.workers)
if (!Number.isInteger(gameCount) || gameCount < 2 || gameCount % 2) throw new Error('--games doit être pair.')
if (!Number.isInteger(workerCount) || workerCount < 1) throw new Error('--workers doit être positif.')
const stockfishNodes = values['stockfish-nodes'] === undefined ? undefined : Number(values['stockfish-nodes'])
if (stockfishNodes !== undefined && (!Number.isInteger(stockfishNodes) || stockfishNodes < 1)) throw new Error('--stockfish-nodes doit être positif.')

const openings = JSON.parse(readFileSync(new URL('../data/openings.json', import.meta.url), 'utf8'))
const output = new URL('../results/humain/', import.meta.url)
mkdirSync(output, { recursive: true })

function ratingPerformance(anchor, score) {
  const bounded = Math.min(.97, Math.max(.03, score))
  return anchor + 400 * Math.log10(bounded / (1 - bounded))
}

class Lc0 extends Stockfish {
  constructor(path, weights) { super(path); this.weights = weights }
  async initialize() {
    await this.request(['uci'], line => line === 'uciok')
    await this.request([
      `setoption name WeightsFile value ${this.weights}`,
      'setoption name Backend value dnnl', 'setoption name Threads value 1', 'isready',
    ], line => line === 'readyok')
  }
}

async function playGame(opponent, elo, index, searchLimit) {
  const automateSide = index % 2 ? 'b' : 'w'
  const { position, repetitions, moves } = openingGame(openings[((index >> 1) * 13 + 3) % openings.length])
  const seed = Math.imul(elo, 0x2b5a1) ^ index
  const randoms = { level: seededRandom(seed), move: seededRandom(seed ^ 1), book: seededRandom(seed ^ 2), cosmetic: seededRandom(seed ^ 3) }
  let clock = 60_000
  await opponent.request(['ucinewgame', 'isready'], line => line === 'readyok')
  let count = repetitions.get(engine.key(position))
  let lastTo = moves.length ? engine.parseSq(moves.at(-1).slice(2, 4)) : -1
  while (true) {
    const legal = engine.legal(position)
    const end = ending(position, count, legal)
    if (end) {
      const score = end.result === '1/2-1/2' ? .5 : Number((end.result === '1-0') === (automateSide === 'w'))
      return { score, timedOut: false }
    }
    if (moves.length >= 400) return { score: null, timedOut: false }
    let code
    if (position.turn === automateSide) code = uci(automateMove(position, elo, randoms, undefined, lastTo))
    else {
      const started = performance.now()
      const timed = searchLimit === 'clock'
      const limit = timed ? `wtime ${clock} btime ${clock} winc 600 binc 600` : searchLimit
      code = (await opponent.search(`position startpos moves ${moves.join(' ')}`, limit)).move
      if (timed) {
        const spent = Math.ceil(performance.now() - started)
        if (spent >= clock) return { score: 1, timedOut: true }
        clock += 600 - spent
      }
    }
    const move = legal.find(candidate => uci(candidate) === code)
    if (!move) throw new Error(`Coup illégal ${code}`)
    lastTo = move.to
    moves.push(code)
    engine.make(position, move)
    count = recordPosition(position, repetitions)
  }
}

async function match(elo, searchLimit, createOpponent) {
  const games = []
  let next = 0
  await Promise.all(Array.from({ length: Math.min(gameCount, workerCount) }, async () => {
    const opponent = await createOpponent()
    try {
      while (next < gameCount) {
        const index = next++
        games[index] = await playGame(opponent, elo, index, searchLimit)
      }
    } finally { opponent.close() }
  }))
  const finished = games.filter(({ score }) => score !== null)
  const played = finished.length
  if (!played) throw new Error(`Aucune partie terminée à ${elo} Elo.`)
  return { played, unfinished: gameCount - played, score: finished.reduce((total, game) => total + game.score, 0) / played,
    timeouts: finished.filter(game => game.timedOut).length }
}

const rows = []
function writeRow(row) {
  rows.push(row)
  writeFileSync(new URL(values.out, output), JSON.stringify(rows, null, 2) + '\n')
  console.log(`Automate ${row.elo} contre ${row.anchor} · ${row.played} parties · ${(100 * row.score).toFixed(1)} %`)
}

if (values.lc0 && values.maia) {
  for (const rating of [1100, 1300, 1500, 1700, 1900]) {
    const weights = join(values.maia, `maia-${rating}.pb.gz`)
    if (!existsSync(weights)) throw new Error(`Réseau Maia absent : ${weights}`)
    const elo = Math.round(fromLichess(rating) / 50) * 50
    const result = await match(elo, 'nodes 1', async () => {
      const opponent = new Lc0(values.lc0, weights)
      try { await opponent.initialize(); return opponent } catch (error) { opponent.close(); throw error }
    })
    const performance = ratingPerformance(rating, result.score)
    writeRow({ anchor: `Maia ${rating}`, elo, ...result, performance: Math.round(fromLichess(performance)) })
  }
}

if (values.stockfish) {
  const levels = values.levels.split(',').map(Number)
  if (levels.some(elo => !Number.isInteger(elo) || elo < 1320 || elo > 2000)) throw new Error('Palier Stockfish hors plage de comparaison.')
  for (const elo of levels) {
    const result = await match(elo, stockfishNodes ? `nodes ${stockfishNodes}` : 'clock', async () => {
      const opponent = new Stockfish(values.stockfish)
      try { await opponent.initialize(); await opponent.setup(elo); return opponent }
      catch (error) { opponent.close(); throw error }
    })
    writeRow({ anchor: `Stockfish UCI_Elo ${elo}`, elo, ...result, nodes: stockfishNodes,
      performanceCCRL: !stockfishNodes && !result.timeouts ? Math.round(ratingPerformance(elo, result.score)) : undefined })
  }
}
