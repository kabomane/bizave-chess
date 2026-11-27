// Construit le livre d'ouvertures humain à partir d'un export Lichess compressé (même source que lichess.mjs).
//   node calibration/automate/humain/livre.mjs [fichier.zst] [--plies 16] [--min 5]
// Écrit calibration/automate/humain/data/livre.json, à copier ensuite vers src/chess/livre.json.
// Plus le préfixe téléchargé est grand, plus le livre couvre de positions (64 Mo est un bon compromis).
import { readFileSync, writeFileSync } from 'node:fs'
import { Readable } from 'node:stream'
import { parseArgs } from 'node:util'
import { constants, createZstdDecompress } from 'node:zlib'
import { startFen, uci } from '../chess.mjs'
import engine from './engine.js'
import { bookKey } from './automate.mjs'

const { values, positionals } = parseArgs({ allowPositionals: true, options: { plies: { type: 'string', default: '16' }, min: { type: 'string', default: '5' } } })
const source = positionals[0] ?? new URL('../data/lichess-octobre-2026-prefix.zst', import.meta.url)
const PLIES = Number(values.plies), MIN = Number(values.min)
const BANDS = [600, 800, 1000, 1200, 1400, 1600, 1800, 2000, 2200]
const KEPT = /^\[Event "Rated (Blitz|Rapid|Classical) game"\]/ // pas de bullet : trop de coups réflexes
const frenchPiece = { N: 'C', B: 'F', R: 'T', Q: 'D', K: 'R' }
const table = new Map() // clé de position → Map(coup UCI → compte par bande)
let read = 0, used = 0

function addGame(game) {
  read++
  if (!KEPT.test(game)) return
  const white = Number(game.match(/\[WhiteElo "(\d+)"\]/)?.[1]), black = Number(game.match(/\[BlackElo "(\d+)"\]/)?.[1])
  if (!white || !black || Math.abs(white - black) > 300) return
  const band = BANDS.reduce((best, value) => Math.abs(value - (white + black) / 2) < Math.abs(best - (white + black) / 2) ? value : best)
  const notation = game.replace(/^\[[^\n]*\]\s*/gm, '').replace(/\{[^}]*\}/g, '').replace(/\d+\.(?:\.\.)?/g, '')
    .trim().split(/\s+/).filter(token => token && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(token))
  const position = engine.fromFEN(startFen)
  used++
  for (let ply = 0; ply < Math.min(PLIES, notation.length); ply++) {
    const legal = engine.legal(position)
    const san = notation[ply].replace(/[!?]+$/, '').replace(/(^|=)([NBRQK])/g, (_, prefix, piece) => prefix + frenchPiece[piece])
    const target = san.match(/([a-h][1-8])(?:=[CFTD])?[+#]?$/)?.[1]
    const move = san.startsWith('O-O')
      ? legal.find(candidate => candidate.flag === (san.startsWith('O-O-O') ? 'q' : 'k'))
      : legal.find(candidate => engine.sqName(candidate.to) === target && engine.san(position, candidate, legal) === san)
    if (!move) return
    const key = bookKey(position)
    if (!table.has(key)) table.set(key, new Map())
    const moves = table.get(key)
    if (!moves.has(uci(move))) moves.set(uci(move), new Array(BANDS.length).fill(0))
    moves.get(uci(move))[BANDS.indexOf(band)]++
    engine.make(position, move)
  }
}

const compressed = readFileSync(source)
let partial = '', offset = 0
while (offset + 8 <= compressed.length) {
  if ((compressed.readUInt32LE(offset) & 0xfffffff0) === 0x184d2a50) { offset += 8 + compressed.readUInt32LE(offset + 4); continue }
  const decoder = createZstdDecompress({ finishFlush: constants.ZSTD_e_flush })
  const stream = Readable.from([compressed.subarray(offset)]).pipe(decoder).setEncoding('utf8')
  try {
    for await (const chunk of stream) {
      const games = (partial + chunk).split(/\r?\n(?=\[Event ")/)
      partial = games.pop()
      for (const game of games) addGame(game.trimStart())
    }
  } catch (error) { if (!used) throw error } // un préfixe tronqué se termine par une erreur de flux : on garde ce qui est lu
  if (!decoder.bytesWritten) break
  offset += decoder.bytesWritten
}

if (partial.trim()) addGame(partial.trimStart())

const positions = {}
let kept = 0
for (const [key, moves] of table) {
  const entry = {}
  for (const [code, counts] of moves) if (counts.reduce((a, b) => a + b, 0) >= MIN) entry[code] = counts
  if (Object.keys(entry).length) { positions[key] = entry; kept++ }
}
writeFileSync(new URL('./data/livre.json', import.meta.url), JSON.stringify({ version: 1, plies: PLIES, bands: BANDS, positions }) + '\n')
console.log(`${used} parties retenues sur ${read} lues · ${kept} positions dans le livre`)
