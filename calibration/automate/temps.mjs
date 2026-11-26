import { readFileSync, writeFileSync } from 'node:fs'
import { performance } from 'node:perf_hooks'
import { botLevel, engine, seededRandom, uci } from './chess.mjs'

const output = new URL('./results/stockfish/', import.meta.url)
const positions = JSON.parse(readFileSync(new URL('positions.json', output), 'utf8'))
const chosen = positions.map((position, index) => ({ index, position })).filter(({ index }) => index % 6 === 0)
const rows = []
for (const { position, index } of chosen) {
  for (const elo of [200, 400, 700, 1000, 1300, 1650, 2000]) {
    const state = engine.fromFEN(position.fen)
    const config = botLevel(elo)
    const start = performance.now()
    const answer = engine.choose(state, config, { random: seededRandom(Math.imul(index + 1, 0x7c7f41)) })
    if (answer) rows.push({ index, elo, move: uci(answer.move), depth: answer.depth, nodes: answer.nodes,
      allowed: config.time, elapsed: Math.round(performance.now() - start) })
  }
}
writeFileSync(new URL('budget-temps.json', output), JSON.stringify(rows, null, 2) + '\n')
console.log(`${rows.length} recherches au budget en temps de l’Automate normal`)
