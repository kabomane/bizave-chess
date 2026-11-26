import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { availableParallelism } from 'node:os'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import { pathToFileURL } from 'node:url'
import { ending, openingGame, recordPosition, seededRandom, startFen, uci } from '../chess.mjs'
import engine from './engine.js'
import { candidateLevel } from './niveau.mjs'
import { decorationPreference, moveDecorations } from './preferences.mjs'

const openings = JSON.parse(readFileSync(new URL('../data/openings.json', import.meta.url), 'utf8'))
const levels = Array.from({ length: 37 }, (_, index) => 200 + 50 * index)
const transitions = [350, 650, 750, 1050, 1250, 1450, 1750, 1950]

export function stressDecorations(random) {
  const position = engine.fromFEN(startFen)
  return {
    finishes: new Set(position.b.flatMap((piece, square) => piece && random() < .25 ? [square] : [])),
    tiles: new Map(Array.from({ length: 64 }, (_, index) => {
      const rank = index >> 3
      return [rank * 16 + (index & 7), rank < 4 ? 'w' : 'b']
    }).filter(() => random() < .15)),
  }
}

function play({ edge, profile, pair, reverse, cosmetics, production }) {
  const seed = Math.imul(edge, 0x4a3b7e) ^ Math.imul(pair + 900, 0x7318d)
  const openingIndex = (pair * 31 + edge / 50 * 7) % openings.length
  const opening = openings[openingIndex]
  const { position, moves, repetitions } = openingGame(opening)
  const players = reverse ? { w: edge, b: edge + (cosmetics ? 0 : 50) } : { w: edge + (cosmetics ? 0 : 50), b: edge }
  const highlight = reverse ? 'b' : 'w'
  const random = { w: seededRandom(seed ^ 0x35b22c), b: seededRandom(seed ^ 0x63622f) }
  const searchRandom = { w: seededRandom(seed ^ 0x3a8bcd), b: seededRandom(seed ^ 0x4709a1) }
  const cosmeticRandom = seededRandom(seed ^ 0x5c04e4)
  let decorations = cosmetics ? stressDecorations(seededRandom(seed ^ 0x72eed4)) : undefined
  if (decorations) {
    const start = engine.fromFEN(startFen)
    for (const code of moves) {
      const move = engine.legal(start).find(item => uci(item) === code)
      decorations = moveDecorations(decorations, move, start.turn)
      engine.make(start, move)
    }
  }
  let repeated = repetitions.get(engine.key(position))
  let changes = 0
  let opportunities = 0
  let styledTurns = 0
  while (true) {
    const legal = engine.legal(position)
    const finish = ending(position, repeated, legal)
    if (finish || moves.length === 320) return { edge, profile, pair, highlight, cosmetics, production, openingIndex,
      ...(finish ?? { result: '*', reason: 'plafond' }), plies: moves.length, changes, opportunities, styledTurns }
    const side = position.turn
    const elo = players[side]
    const config = candidateLevel(elo, searchRandom[side], profile)
    const select = cosmetics && side === highlight ? decorationPreference(decorations, cosmeticRandom) : undefined
    if (select) styledTurns++
    const prefer = select ? (...args) => { opportunities++; return select(...args) } : undefined
    const maxNodes = production ? 2000 + Math.max(0, elo - 1000) * 10 : 256 + Math.round((elo - 200) / 10)
    const answer = engine.choose(position, config, { random: random[side], maxNodes, prefer })
    const played = legal.find(move => uci(move) === uci(answer.move))
    if (!played) throw new Error('Coup illégal dans le banc de calibration.')
    if (answer.move !== answer.moveWithoutPreference) {
      if (answer.score < answer.scoreWithoutPreference || answer.score > answer.scoreWithoutPreference + 12) throw new Error('Préférence hors marge.')
      changes++
    }
    if (decorations) decorations = moveDecorations(decorations, played, side)
    moves.push(uci(played))
    engine.make(position, played)
    repeated = recordPosition(position, repetitions)
  }
}

if (!isMainThread) {
  parentPort.on('message', task => parentPort.postMessage([play({ ...task, reverse: false }), play({ ...task, reverse: true })]))
} else if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({ options: {
    mode: { type: 'string', default: 'transitions' }, profile: { type: 'string', default: 'lisse' },
    workers: { type: 'string', default: String(Math.min(12, availableParallelism())) },
  } })
  const tasks = []
  function schedule(edge, profile, pairs, cosmetics = false, production = false) {
    for (let pair = 0; pair < pairs; pair++) tasks.push({ edge, profile, pair, cosmetics, production })
  }
  switch (values.mode) {
    case 'transitions':
      for (const profile of ['base', 'lisse', 'tirage']) for (const low of transitions) schedule(low, profile, 48)
      break
    case 'jeu':
      for (const profile of ['base', values.profile]) for (const low of [350, 750, 1050]) schedule(low, profile, 16, false, true)
      break
    case 'preferences':
      for (const elo of levels) schedule(elo, values.profile, 16, true)
      break
    default: throw new Error('Mode de mesure invalide.')
  }
  const directory = new URL('../results/candidat/', import.meta.url)
  mkdirSync(directory, { recursive: true })
  const output = new URL(`${values.mode}${values.mode === 'transitions' ? '' : `-${values.profile}`}.jsonl`, directory)
  writeFileSync(output, '')
  let next = 0
  let done = 0
  const count = Number(values.workers)
  if (!Number.isSafeInteger(count) || count < 1) throw new Error('Nombre de workers invalide.')
  await Promise.all(Array.from({ length: Math.min(count, tasks.length) }, () => new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url))
    worker.on('error', reject)
    worker.on('message', rows => {
      appendFileSync(output, rows.map(row => JSON.stringify(row) + '\n').join(''))
      done += rows.length
      if (done % 200 === 0 || done === tasks.length * 2) console.log(`${values.mode} ${done}/${tasks.length * 2}`)
      dispatch()
    })
    function dispatch() {
      if (next === tasks.length) void worker.terminate().then(resolve, reject)
      else worker.postMessage(tasks[next++])
    }
    dispatch()
  })))
}
