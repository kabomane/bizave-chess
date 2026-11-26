import { readFileSync, writeFileSync } from 'node:fs'
import { engine, seededRandom, startFen, uci } from './chess.mjs'

const random = seededRandom(75241)
const openings = [{ name: 'Position initiale', eco: 'initiale', moves: [] }]
const keys = new Set()
const frenchPiece = { N: 'C', B: 'F', R: 'T', Q: 'D', K: 'R' }
for (const family of 'abcde') {
  const input = readFileSync(new URL(`./data/${family}.tsv`, import.meta.url), 'utf8').trim().split(/\r?\n/).slice(1)
  const candidates = input.map(line => ({ line, order: random() })).sort((a, b) => a.order - b.order)
  let accepted = 0
  for (const { line } of candidates) {
    const [eco, name, pgn] = line.split('\t')
    const sans = pgn.replace(/\d+\.(?:\.\.)?/g, '').trim().split(/\s+/)
    if (sans.length < 6 || sans.length > 12) continue
    const position = engine.fromFEN(startFen)
    const moves = []
    for (const san of sans) {
      const legal = engine.legal(position)
      const translated = san.replace(/(^|=)([NBRQK])/g, (_, prefix, piece) => prefix + frenchPiece[piece])
      const move = legal.find(candidate => engine.san(position, candidate, legal) === translated)
      if (!move) break
      moves.push(uci(move))
      engine.make(position, move)
    }
    if (moves.length !== sans.length) continue
    const key = engine.key(position)
    if (keys.has(key) || Math.abs(engine.evaluate(position)) > 90) continue
    openings.push({ name, eco, moves })
    keys.add(key)
    if (++accepted === 15) break
  }
  if (accepted !== 15) throw new Error(`Catalogue insuffisant pour ECO ${family}`)
}
writeFileSync(new URL('./data/openings.json', import.meta.url), JSON.stringify(openings, null, 2) + '\n')
console.log(`${openings.length} positions de départ`)
