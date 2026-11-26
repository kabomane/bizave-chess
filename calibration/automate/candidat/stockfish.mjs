import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { seededRandom, uci } from '../chess.mjs'
import { Stockfish } from '../stockfish.mjs'
import engine from './engine.js'
import { candidateLevel } from './niveau.mjs'
import { decorationPreference } from './preferences.mjs'

const output = new URL('../results/candidat/', import.meta.url)
const suite = JSON.parse(readFileSync(new URL('../results/stockfish/positions.json', import.meta.url), 'utf8'))
const stockfish = new Stockfish(process.argv[2])
const rows = []
try {
  await stockfish.initialize()
  for (let elo = 200; elo <= 2000; elo += 50) {
    let inspected = 0
    for (let probe = 0; probe < suite.length && inspected < 4; probe++) {
      const index = (probe * 17 + elo / 50) % suite.length
      const sample = suite[index]
      const position = engine.fromFEN(sample.fen)
      const seed = Math.imul(elo + index, 0x53bee5)
      const random = seededRandom(seed ^ 0x64331)
      const decorations = { finishes: new Set(), tiles: new Map() }
      for (let rank = 0; rank < 8; rank++) for (let file = 0; file < 8; file++) {
        const square = rank * 16 + file
        if (position.b[square] && random() < .35) decorations.finishes.add(square)
        if (random() < .25) decorations.tiles.set(square, rank < 4 ? 'w' : 'b')
      }
      const settings = candidateLevel(elo, seededRandom(seed ^ 0x634ec), 'lisse')
      const choice = engine.choose(position, settings, { random: seededRandom(seed ^ 0x155d20),
        maxNodes: 2000 + Math.max(0, elo - 1000) * 10, prefer: decorationPreference(decorations, () => 0) })
      if (!choice || choice.move === choice.moveWithoutPreference) continue
      const before = uci(choice.moveWithoutPreference)
      const after = uci(choice.move)
      const evaluate = async move => {
        await stockfish.request(['ucinewgame', 'isready'], line => line === 'readyok')
        return stockfish.search(`position fen ${sample.fen}`, 'nodes 35000', move)
      }
      rows.push({ elo, index, before, after, internalBefore: choice.scoreWithoutPreference, internalAfter: choice.score,
        sfBefore: await evaluate(before), sfAfter: await evaluate(after) })
      inspected++
    }
  }
} finally { stockfish.close() }
mkdirSync(output, { recursive: true })
writeFileSync(new URL('stockfish-preferences.json', output), JSON.stringify(rows, null, 2) + '\n')
console.log(`Contre-vérification Stockfish : ${rows.length} changements de coup proposés.`)
