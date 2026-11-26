import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { botLevel, ending, engine, openingGame, recordPosition, seededRandom, uci } from './chess.mjs'
import { Stockfish } from './stockfish.mjs'

const { values } = parseArgs({ options: { workers: { type: 'string', default: '3' }, stockfish: { type: 'string' } } })
const diagnosticLevels = [200, 400, 700, 1000, 1300, 1650, 2000]
const openings = JSON.parse(readFileSync(new URL('./data/openings.json', import.meta.url), 'utf8'))
const output = new URL('./results/stockfish/', import.meta.url)
mkdirSync(output, { recursive: true })
const gamesFile = new URL('games.jsonl', output)
const played = new Set(existsSync(gamesFile) ? readFileSync(gamesFile, 'utf8').trim().split('\n').filter(Boolean).map(line => JSON.parse(line).id) : [])
const tasks = []
for (const elo of diagnosticLevels) {
  for (let game = 0; game < 10; game++) tasks.push({ elo, game, anchor: 0 })
}
for (const elo of [1350, 1650, 2000]) {
  for (let game = 0; game < 10; game++) tasks.push({ elo, game, anchor: elo })
}
const pending = tasks.map(task => ({ ...task, id: `${task.elo}-${task.anchor}-${task.game}` })).filter(task => !played.has(task.id))
let cursor = 0

async function play(task, reference) {
  const { id, elo, game, anchor } = task
  const openingIndex = ((game >> 1) * 13 + 3) % openings.length
  const { position, repetitions, moves } = openingGame(openings[openingIndex])
  const automateSide = game % 2 ? 'b' : 'w'
  const random = seededRandom(Math.imul(elo, 0x77a39b25) ^ (game >> 1))
  const config = botLevel(elo)
  const maxNodes = 2000 + Math.max(0, elo - 1000) * 10
  await reference.setup(anchor)
  let count = repetitions.get(engine.key(position))
  let depthSum = 0
  let automateMoves = 0
  while (true) {
    const legal = engine.legal(position)
    const end = ending(position, count, legal)
    if (end || moves.length >= 300) return { id, elo, anchor, automateSide, openingIndex, moves, depthSum, automateMoves,
      ...(end ?? { result: '*', reason: 'plafond' }) }
    let code
    if (position.turn === automateSide) {
      const choice = engine.choose(position, config, { random, maxNodes })
      code = uci(choice.move)
      depthSum += choice.depth
      automateMoves++
    } else code = (await reference.search(`position startpos moves ${moves.join(' ')}`, 'nodes 2000')).move
    const move = legal.find(candidate => uci(candidate) === code)
    if (!move) throw new Error(`Coup illégal ${code} dans ${id} après ${moves.join(' ')}`)
    moves.push(code)
    engine.make(position, move)
    count = recordPosition(position, repetitions)
  }
}

await Promise.all(Array.from({ length: Number(values.workers) }, async (_, index) => {
  const reference = new Stockfish(values.stockfish)
  try {
    const identity = await reference.initialize()
    if (index === 0) writeFileSync(new URL('uci.txt', output), identity.join('\n') + '\n')
    while (cursor < pending.length) {
      const row = await play(pending[cursor++], reference)
      appendFileSync(gamesFile, JSON.stringify(row) + '\n')
      played.add(row.id)
      if (played.size % 10 === 0 || played.size === tasks.length) console.log(`Stockfish ${played.size}/${tasks.length}`)
    }
  } finally { reference.close() }
}))
