// Banc du profil humain, au réglage exact du jeu (livre + recherche + préférences de finitions et dalles).
//   node calibration/automate/humain/banc.mjs --mode ecarts --count 200 --workers 12
//   node calibration/automate/humain/banc.mjs --mode fins
// Les résultats vont dans calibration/automate/results/humain/. Une partie interrompue est reprise au relancement.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { availableParallelism } from 'node:os'
import { parseArgs } from 'node:util'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import { ending, openingGame, recordPosition, seededRandom, startFen, uci } from '../chess.mjs'
import engine from './engine.js'
import { automateMove, MAX_ELO, MIN_ELO, pairs, STEP, useTables } from './automate.mjs'
import { moveDecorations } from './preferences.mjs'

const openings = JSON.parse(readFileSync(new URL('../data/openings.json', import.meta.url), 'utf8'))
const randoms = seed => ({ level: seededRandom(seed ^ 0x3a8bcd), move: seededRandom(seed ^ 0x35b22c), book: seededRandom(seed ^ 0x6b0a1f), cosmetic: seededRandom(seed ^ 0x5c04e4) })

// Mêmes décorations de stress que candidat/banc.mjs : les préférences restent actives pendant toute la mesure.
function stressDecorations(random) {
  const position = engine.fromFEN(startFen)
  return {
    finishes: new Set(position.b.flatMap((piece, square) => piece && random() < .25 ? [square] : [])),
    tiles: new Map(Array.from({ length: 64 }, (_, index) => [(index >> 3) * 16 + (index & 7), (index >> 3) < 4 ? 'w' : 'b'])
      .filter(() => random() < .15)),
  }
}

function playPair({ low, index, runSeed }) {
  const pair = index >> 1, reverse = index % 2 === 1
  const seed = runSeed ^ Math.imul(low + 7, 0x2f6b4d) ^ Math.imul(pair + 311, 0x51c1d)
  // La moitié des parties part de la position initiale (livre actif), l'autre moitié d'une ouverture variée.
  const opening = pair % 2 ? openings[(pair * 31 + low / 50 * 7) % openings.length] : openings[0]
  const { position, moves, repetitions } = openingGame(opening)
  const elo = reverse ? { w: low, b: low + STEP } : { w: low + STEP, b: low }
  const random = { w: randoms(seed ^ 0x1111), b: randoms(seed ^ 0x2222) }
  let decorations = stressDecorations(seededRandom(seed ^ 0x72eed4))
  const start = engine.fromFEN(startFen)
  for (const code of moves) {
    const move = engine.legal(start).find(item => uci(item) === code)
    decorations = moveDecorations(decorations, move, start.turn)
    engine.make(start, move)
  }
  const stats = { book: 0, depth: 0, searched: 0, changes: 0 }
  let count = repetitions.get(engine.key(position))
  let lastTo = moves.length ? engine.parseSq(moves.at(-1).slice(2, 4)) : -1
  while (true) {
    const legal = engine.legal(position)
    const finish = ending(position, count, legal)
    if (finish || moves.length >= 400) return { low, index, high: reverse ? 'b' : 'w', openingIndex: openings.indexOf(opening),
      ...(finish ?? { result: '*', reason: 'plafond' }), plies: moves.length, ...stats }
    const side = position.turn
    const chosen = automateMove(position, elo[side], random[side], decorations, lastTo, stats)
    const move = legal.find(item => item.from === chosen?.from && item.to === chosen.to && item.promo === chosen.promo)
    if (!move) throw new Error(`Coup illégal au demi-coup ${moves.length + 1}`)
    decorations = moveDecorations(decorations, move, side)
    lastTo = move.to
    moves.push(uci(move))
    engine.make(position, move)
    count = recordPosition(position, repetitions)
  }
}

function endgames() {
  const cases = { 'roi et dame': '8/8/8/4k3/8/8/8/3QK3 w - - 0 1', 'roi et tour': '8/8/8/4k3/8/8/8/R3K3 w - - 0 1' }
  const rows = []
  for (const [name, fen] of Object.entries(cases)) for (let elo = MIN_ELO; elo <= MAX_ELO; elo += 400) {
    let mates = 0
    for (let game = 0; game < 20; game++) {
      const position = engine.fromFEN(fen), repetitions = new Map()
      const own = randoms(elo * 31 + game), defence = randoms(game + 9000)
      let count = recordPosition(position, repetitions)
      while (true) {
        const legal = engine.legal(position)
        const finish = ending(position, count, legal)
        if (finish) { mates += Number(finish.reason === 'mat'); break }
        engine.make(position, automateMove(position, position.turn === 'w' ? elo : MAX_ELO, position.turn === 'w' ? own : defence))
        count = recordPosition(position, repetitions)
      }
    }
    rows.push({ name, elo, mates, games: 20 })
    console.log(`${name} · ${elo} · mat ${mates}/20`)
  }
  return rows
}

if (!isMainThread) {
  if (workerData.points) useTables({ points: workerData.points })
  parentPort.on('message', tasks => {
    for (const task of tasks) parentPort.postMessage({ result: playPair(task) })
    parentPort.postMessage({ done: true })
  })
} else {
  const { values } = parseArgs({ options: {
    mode: { type: 'string', default: 'ecarts' }, count: { type: 'string', default: '200' },
    workers: { type: 'string', default: String(Math.min(12, availableParallelism())) }, table: { type: 'string' },
    levels: { type: 'string' }, out: { type: 'string', default: 'ecarts' }, seed: { type: 'string', default: '0' },
  } })
  const output = new URL('../results/humain/', import.meta.url)
  mkdirSync(output, { recursive: true })
  const points = values.table ? JSON.parse(readFileSync(values.table, 'utf8')).points : undefined
  if (points) useTables({ points })
  if (values.mode === 'fins') writeFileSync(new URL('fins.json', output), JSON.stringify(endgames(), null, 2) + '\n')
  else if (values.mode === 'ecarts') {
    const count = Number(values.count)
    if (!Number.isInteger(count) || count < 2 || count % 2) throw new Error('--count doit être pair.')
    const checkedPairs = values.levels ? [...new Set(values.levels.split(',').map(Number))] : pairs
    const workerCount = Number(values.workers)
    const runSeed = Number(values.seed)
    if (checkedPairs.some(low => !Number.isInteger(low) || low < MIN_ELO || low > MAX_ELO - STEP)) throw new Error('Paire Elo hors échelle.')
    if (!Number.isSafeInteger(runSeed) || !Number.isInteger(workerCount) || workerCount < 1) throw new Error('Graine ou nombre de workers invalide.')
    const directory = new URL(`${values.out}/`, output)
    mkdirSync(directory, { recursive: true })
    const stamp = new URL('run.json', directory)
    const hash = createHash('sha256').update(JSON.stringify({ points, runSeed }))
    const files = ['engine.js', 'automate.mjs', 'data/livre.json', 'preferences.mjs', 'banc.mjs', '../data/openings.json']
    if (!points) files.push('niveaux.json')
    for (const file of files) {
      hash.update(readFileSync(new URL(file, import.meta.url)))
    }
    const fingerprint = hash.digest('hex')
    if (existsSync(stamp) && JSON.parse(readFileSync(stamp, 'utf8')).fingerprint !== fingerprint) {
      throw new Error('Les réglages du banc ont changé. Indique un nouveau dossier avec --out.')
    }
    writeFileSync(stamp, JSON.stringify({ fingerprint, points, runSeed }) + '\n')
    const tasks = []
    for (const low of checkedPairs) {
      const file = new URL(`${low}.jsonl`, directory)
      const done = new Set(existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map(line => JSON.parse(line).index) : [])
      for (let index = 0; index < count; index++) if (!done.has(index)) tasks.push({ low, index, runSeed })
    }
    tasks.sort((a, b) => (a.index >> 1) - (b.index >> 1) || a.low - b.low || a.index - b.index)
    const batches = []
    for (let start = 0; start < tasks.length; start += 8) batches.push(tasks.slice(start, start + 8))
    let next = 0, finished = 0
    console.log(`${tasks.length} parties à jouer sur ${checkedPairs.length} écarts de ${STEP} Elo`)
    await Promise.all(Array.from({ length: Math.min(workerCount, batches.length) }, () => new Promise((resolve, reject) => {
      const worker = new Worker(new URL(import.meta.url), { workerData: { points } })
      worker.on('error', reject)
      worker.on('message', ({ result, done }) => {
        if (done) { dispatch(); return }
        appendFileSync(new URL(`${result.low}.jsonl`, directory), JSON.stringify(result) + '\n')
        finished++
        if (finished % 40 === 0) console.log(`${finished}/${tasks.length}`)
      })
      function dispatch() { if (next < batches.length) worker.postMessage(batches[next++]); else void worker.terminate().then(resolve, reject) }
      dispatch()
    })))
  } else throw new Error(`Mode inconnu ${values.mode}`)
}
