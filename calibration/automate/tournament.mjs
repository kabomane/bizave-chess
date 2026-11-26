import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { parseArgs } from 'node:util'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import { playInternal } from './chess.mjs'

const openings = JSON.parse(readFileSync(new URL('./data/openings.json', import.meta.url), 'utf8'))

function game(elo, index, count, budget, maxPly) {
  const pair = index >> 1
  const opponent = elo === 200 ? 250 : elo === 2000 ? 1950 : pair < count / 4 ? elo - 50 : elo + 50
  const openingIndex = (pair * 31 + elo / 50 * 7) % openings.length
  const white = index % 2 ? opponent : elo
  const black = index % 2 ? elo : opponent
  const seed = Math.imul(elo, 0x7c7f41) ^ Math.imul(pair + 73, 0x33e8329)
  return { elo, index, white, black, openingIndex, ...playInternal(openings[openingIndex], white, black, seed, budget, maxPly) }
}

if (!isMainThread) {
  const { count, budget, maxPly } = workerData
  parentPort.on('message', ({ elo, indexes }) => {
    const results = indexes.map(index => game(elo, index, count, budget, maxPly))
    parentPort.postMessage(results)
  })
} else {
  const { values } = parseArgs({ options: {
    count: { type: 'string', default: '1000' }, workers: { type: 'string', default: String(Math.min(12, availableParallelism())) },
    budget: { type: 'string', default: '256' }, maxPly: { type: 'string', default: '300' }, out: { type: 'string', default: 'tournoi' },
    levels: { type: 'string', default: Array.from({ length: 37 }, (_, index) => 200 + 50 * index).join(',') },
  } })
  const count = Number(values.count)
  const budget = values.budget
  const maxPly = Number(values.maxPly)
  const levels = values.levels.split(',').map(Number)
  if (!Number.isInteger(count) || count <= 0 || count % 4 || !Number.isInteger(maxPly) || maxPly <= 12 ||
    !levels.every(elo => elo >= 200 && elo <= 2000 && elo % 50 === 0) ||
    (budget !== 'jeu' && (!Number.isInteger(Number(budget)) || Number(budget) < 1))) throw new Error('Paramètres invalides.')
  const workerCount = Number(values.workers)
  if (!Number.isInteger(workerCount) || workerCount < 1) throw new Error('Nombre de workers invalide.')
  const directory = new URL(`./results/${values.out}/`, import.meta.url)
  mkdirSync(directory, { recursive: true })
  const metadata = new URL('run.json', directory)
  const manifest = JSON.stringify({ count, levels, budget, maxPly, openings: openings.length })
  if (existsSync(metadata) && readFileSync(metadata, 'utf8') !== manifest) throw new Error('Les paramètres diffèrent du tournoi enregistré.')
  writeFileSync(metadata, manifest)
  const queues = levels.map(elo => {
    const output = new URL(`${elo}.jsonl`, directory)
    const seen = new Set(existsSync(output) ? readFileSync(output, 'utf8').trim().split('\n').filter(Boolean)
      .map(line => JSON.parse(line).index) : [])
    return Array.from({ length: count }, (_, index) => index).filter(index => !seen.has(index))
  })
  const work = []
  for (let start = 0; start < count; start += 16) {
    for (const [index, elo] of levels.entries()) {
      const indexes = queues[index].slice(start, start + 16)
      if (indexes.length) work.push({ elo, indexes })
    }
  }
  const total = count * levels.length
  let complete = total - queues.reduce((sum, queue) => sum + queue.length, 0)
  let next = 0
  const started = Date.now()
  console.log(`${complete}/${total} parties enregistrées, ${workerCount} workers, budget ${budget}`)
  const timer = setInterval(() => console.log(`${complete}/${total} parties · ${Math.round((Date.now() - started) / 1000)} s`), 15000)
  try {
    await Promise.all(Array.from({ length: Math.min(work.length, workerCount) }, () => new Promise((resolve, reject) => {
      const worker = new Worker(new URL(import.meta.url), { workerData: { count, budget, maxPly } })
      worker.on('error', reject)
      worker.on('message', rows => {
        const output = new URL(`${rows[0].elo}.jsonl`, directory)
        appendFileSync(output, rows.map(row => JSON.stringify(row) + '\n').join(''))
        complete += rows.length
        dispatch()
      })
      function dispatch() {
        if (next < work.length) worker.postMessage(work[next++])
        else void worker.terminate().then(resolve, reject)
      }
      dispatch()
    })))
    console.log(`${complete}/${total} parties · ${Math.round((Date.now() - started) / 1000)} s`)
  } finally { clearInterval(timer) }
}
