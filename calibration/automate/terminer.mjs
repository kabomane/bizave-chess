import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import { playInternal } from './chess.mjs'

const original = new URL('./results/tournoi/', import.meta.url)
const output = new URL('./results/tournoi-fins/', import.meta.url)
const read = url => existsSync(url) ? readFileSync(url, 'utf8').split('\n').filter(Boolean).map(line => JSON.parse(line)) : []
const manifest = JSON.parse(readFileSync(new URL('run.json', original), 'utf8'))
const openings = JSON.parse(readFileSync(new URL('./data/openings.json', import.meta.url), 'utf8'))

if (isMainThread) {
  mkdirSync(output, { recursive: true })
  const groups = manifest.levels.map(elo => {
    const recorded = read(new URL(`${elo}.jsonl`, original))
    if (recorded.length !== manifest.count) throw new Error(`Le palier ${elo} est encore en cours.`)
    const continued = new Set(read(new URL(`${elo}.jsonl`, output)).map(row => row.index))
    return recorded.filter(row => row.result === '*' && !continued.has(row.index))
  })
  const jobs = groups.flat()
  const capacity = Math.min(12, availableParallelism(), jobs.length)
  const lanes = Array.from({ length: capacity }, () => [])
  for (let index = 0; index < jobs.length; index++) lanes[index % capacity].push(jobs[index])
  let finished = 0
  console.log(`${jobs.length} parties à reprendre après le premier plafond`)
  await Promise.all(lanes.map(batch => new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: batch })
    worker.on('message', row => {
      appendFileSync(new URL(`${row.elo}.jsonl`, output), JSON.stringify(row) + '\n')
      if (++finished % 100 === 0 || finished === jobs.length) console.log(`${finished}/${jobs.length} fins`)
    })
    worker.on('error', reject)
    worker.on('exit', code => code ? reject(new Error(`Processus de reprise arrêté (${code})`)) : resolve())
  })))
} else {
  for (const row of workerData) {
    const seed = Math.imul(row.elo, 0x7c7f41) ^ Math.imul((row.index >> 1) + 73, 0x33e8329)
    const continuation = playInternal(openings[row.openingIndex], row.white, row.black, seed, manifest.budget, 12700, undefined, row)
    if (continuation.result === '*') throw new Error(`Plafond théorique atteint : ${row.elo}-${row.index}`)
    parentPort.postMessage({ ...row, ...continuation })
  }
}
