import { readFileSync, writeFileSync } from 'node:fs'
import { Readable } from 'node:stream'
import { constants, createZstdDecompress } from 'node:zlib'
import { botLevel, engine, fen, seededRandom, startFen, uci } from './chess.mjs'
import { Stockfish } from './stockfish.mjs'

const bands = [400, 600, 800, 1000, 1200, 1400, 1600, 1800, 2000]
const quota = 20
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
  for (let ply = 0; ply <= available.ply; ply++) {
    const legal = engine.legal(position)
    const san = notation[ply].replace(/(^|=)([NBRQK])/g, (_, prefix, piece) => prefix + frenchPiece[piece])
    const move = legal.find(c => engine.san(position, c, legal) === san)
    if (!move) return
    if (ply === available.ply) available.samples.push({ gameUrl, ply, rating: available.rating, band: available.band, fen: fen(position), played: uci(move) })
    else engine.make(position, move)
  }
}

const prefix = new URL('./data/lichess-octobre-2026-prefix.zst', import.meta.url)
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
  for await (const chunk of stream) {
    const games = (partial + chunk).split(/\r?\n(?=\[Event ")/)
    partial = games.pop()
    for (const game of games) sampleGame(game.trimStart())
  }
  if (!decoder.bytesWritten) break
  offset += decoder.bytesWritten
}
if (![...samples.values()].some(group => group.length)) throw new Error('Aucune partie rapide échantillonnée.')

const stockfish = new Stockfish(process.argv[2])
const rows = []
try {
  await stockfish.initialize()
  for (const sample of [...samples.values()].flat()) {
    const position = engine.fromFEN(sample.fen)
    const elo = Math.max(200, Math.min(2000, Math.round(sample.rating / 50) * 50))
    const bot = engine.choose(position, botLevel(elo), { random: seededRandom(rows.length + 1), maxNodes: 2000 + Math.max(0, elo - 1000) * 10 })
    if (!bot) continue
    const command = `position fen ${sample.fen}`
    const best = await stockfish.search(command, 'nodes 12000')
    const chosen = uci(bot.move)
    const human = sample.played === best.move ? best : await stockfish.search(command, 'nodes 12000', sample.played)
    const automate = chosen === best.move ? best : chosen === sample.played ? human : await stockfish.search(command, 'nodes 12000', chosen)
    rows.push({ ...sample, elo, best, human, automate })
    if (rows.length % 25 === 0) console.log(`Lichess : ${rows.length} coups humains comparés`)
  }
} finally { stockfish.close() }
writeFileSync(new URL('./results/lichess-rapid.json', import.meta.url), JSON.stringify({ inspected, rapidGames, quota, bands, rows }) + '\n')
console.log(`Lichess : ${rows.length} positions, ${rapidGames} parties rapides sur ${inspected} lues`)
