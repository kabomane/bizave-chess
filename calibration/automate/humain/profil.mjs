// Profil « humain » : sur des positions de vraies parties Lichess, compare le coup humain et celui de l'Automate
// réglé au palier équivalent. Cible du réglage : mêmes taux d'erreurs que les humains de la bande.
//   node calibration/automate/humain/profil.mjs [stockfish] [--quota 200]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { Readable } from 'node:stream'
import { constants, createZstdDecompress } from 'node:zlib'
import { parseArgs } from 'node:util'
import { fen, seededRandom, startFen, uci } from '../chess.mjs'
import { Stockfish } from '../stockfish.mjs'
import engine from './engine.js'
import { automateMove, fromLichess, MAX_ELO, MIN_ELO, useTables } from './automate.mjs'

const { values, positionals } = parseArgs({ allowPositionals: true, options: {
  quota: { type: 'string', default: '200' }, source: { type: 'string' }, table: { type: 'string' }, out: { type: 'string', default: 'profil.json' },
} })
if (values.table) useTables({ points: JSON.parse(readFileSync(values.table, 'utf8')).points })
const bands = [600, 800, 1000, 1200, 1400, 1600, 1800, 2000, 2200]
const quota = Number(values.quota)
const samples = new Map(bands.map(band => [band, []]))
const frenchPiece = { N: 'C', B: 'F', R: 'T', Q: 'D', K: 'R' }
const random = seededRandom(636239)
let inspected = 0
let rapidGames = 0

function sampleGame(game) {
  inspected++
  if (!game.startsWith('[Event "Rated Rapid game"]')) return
  rapidGames++
  const white = Number(game.match(/\[WhiteElo "(\d+)"\]/)?.[1])
  const black = Number(game.match(/\[BlackElo "(\d+)"\]/)?.[1])
  const gameUrl = game.match(/\[Site "(https:\/\/lichess\.org\/(?:game\/)?\w+)"\]/)?.[1]
  if (!gameUrl) return
  const notation = game.replace(/^\[[^\n]*\]\s*/gm, '').replace(/\{[^}]*\}/g, '')
    .replace(/\d+\.(?:\.\.)?/g, '').trim().split(/\s+/)
  const lower = 14
  const upper = Math.min(75, notation.length - 4)
  if (upper <= lower) return
  const start = lower + Math.floor(random() * (upper - lower + 1))
  const available = [start, start + 1].map(ply => {
    const rating = ply % 2 ? black : white
    const band = Math.floor((rating + 100) / 200) * 200
    return { ply, rating, band, samples: samples.get(band) }
  }).find(entry => entry.samples && entry.samples.length < quota)
  if (!available) return

  const position = engine.fromFEN(startFen)
  let lastTo = -1
  for (let ply = 0; ply <= available.ply; ply++) {
    const legal = engine.legal(position)
    const san = notation[ply].replace(/[!?]+$/, '').replace(/(^|=)([NBRQK])/g, (_, prefix, piece) => prefix + frenchPiece[piece])
    const target = san.match(/([a-h][1-8])(?:=[CFTD])?[+#]?$/)?.[1]
    const move = san.startsWith('O-O')
      ? legal.find(candidate => candidate.flag === (san.startsWith('O-O-O') ? 'q' : 'k'))
      : legal.find(candidate => engine.sqName(candidate.to) === target && engine.san(position, candidate, legal) === san)
    if (!move) return
    if (ply === available.ply) available.samples.push({ gameUrl, ply, rating: available.rating, band: available.band, fen: fen(position), played: uci(move), lastTo })
    else { engine.make(position, move); lastTo = move.to }
  }
}

const prefix = values.source ?? new URL('../data/lichess-octobre-2026-prefix.zst', import.meta.url)
const compressed = readFileSync(prefix)
let partial = ''
let offset = 0
while (offset + 8 <= compressed.length && [...samples.values()].some(group => group.length < quota)) {
  // Each Lichess block has a skippable Zstandard frame before the compressed text.
  if ((compressed.readUInt32LE(offset) & 0xfffffff0) === 0x184d2a50) {
    offset += 8 + compressed.readUInt32LE(offset + 4)
    continue
  }
  const decoder = createZstdDecompress({ finishFlush: constants.ZSTD_e_flush })
  const stream = Readable.from([compressed.subarray(offset)]).pipe(decoder).setEncoding('utf8')
  try {
    for await (const chunk of stream) {
      const games = (partial + chunk).split(/\r?\n(?=\[Event ")/)
      partial = games.pop()
      for (const game of games) sampleGame(game.trimStart())
    }
  } catch (error) { if (![...samples.values()].some(group => group.length)) throw error }
  if (!decoder.bytesWritten) break
  offset += decoder.bytesWritten
}
if (![...samples.values()].some(group => group.length)) throw new Error('Aucune partie rapide échantillonnée.')

const stockfish = new Stockfish(positionals[0])
const rows = []
try {
  await stockfish.initialize()
  for (const sample of [...samples.values()].flat()) {
    const position = engine.fromFEN(sample.fen)
    const elo = Math.max(MIN_ELO, Math.min(MAX_ELO, Math.round(fromLichess(sample.rating) / 50) * 50))
    const seed = rows.length + 1
    const move = automateMove(position, elo, { level: seededRandom(seed), move: seededRandom(seed ^ 1), book: seededRandom(seed ^ 2), cosmetic: seededRandom(seed ^ 3) }, undefined, sample.lastTo)
    if (!move) continue
    const command = `position fen ${sample.fen}`
    const best = await stockfish.search(command, 'nodes 12000')
    const chosen = uci(move)
    const human = sample.played === best.move ? best : await stockfish.search(command, 'nodes 12000', sample.played)
    const automate = chosen === best.move ? best : chosen === sample.played ? human : await stockfish.search(command, 'nodes 12000', chosen)
    rows.push({ ...sample, elo, best, human, automate })
    if (rows.length % 25 === 0) console.log(`Lichess : ${rows.length} coups humains comparés`)
  }
} finally { stockfish.close() }
mkdirSync(new URL('../results/humain/', import.meta.url), { recursive: true })
writeFileSync(new URL(`../results/humain/${values.out}`, import.meta.url), JSON.stringify({ inspected, rapidGames, quota, bands, rows }) + '\n')
const comparableScore = ({ type, score }) => type === 'mate' ? Math.sign(score) * 2000 : type === 'cp' ? Math.max(-2000, Math.min(2000, score)) : undefined
const loss = (row, side) => {
  const best = comparableScore(row.best), chosen = comparableScore(row[side])
  return best === undefined || chosen === undefined ? undefined : Math.max(0, best - chosen)
}
console.log('Bande Lichess · positions · perte moy. humain / Automate · ≥100 cp humain / Automate · ≥300 cp humain / Automate · même coup que l’humain')
for (const band of bands) {
  const group = rows.filter(row => row.band === band)
  const pct = (side, limit) => {
    const values = group.map(row => loss(row, side)).filter(value => value !== undefined)
    return values.length ? (100 * values.filter(value => value >= limit).length / values.length).toFixed(0) : '—'
  }
  const mean = side => { const values = group.map(row => loss(row, side)).filter(value => value !== undefined); return (values.reduce((a, b) => a + Math.min(1000, b), 0) / Math.max(1, values.length)).toFixed(0) }
  const same = (100 * group.filter(row => row.automate.move === row.played).length / Math.max(1, group.length)).toFixed(0)
  console.log(`${band} · ${group.length} · ${mean('human')} / ${mean('automate')} cp · ${pct('human', 100)} / ${pct('automate', 100)} % · ${pct('human', 300)} / ${pct('automate', 300)} % · ${same} %`)
}
console.log(`Lichess : ${rows.length} positions, ${rapidGames} parties rapides sur ${inspected} lues`)
