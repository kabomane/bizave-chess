import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import { engine, playInternal } from './chess.mjs'

const directory = new URL('./results/ablation/', import.meta.url)
const variant = new URL('engine-material.mjs', directory)
const openings = JSON.parse(readFileSync(new URL('./data/openings.json', import.meta.url), 'utf8'))
const levels = [400, 1000, 1650]
const gamesPerLevel = 120

if (isMainThread) {
  mkdirSync(directory, { recursive: true })
  const original = readFileSync(new URL('./snapshot/engine.js', import.meta.url), 'utf8')
  const start = original.indexOf('  function evaluate(pos) {')
  const end = original.indexOf('  // ---- Recherche ----', start)
  if (start < 0 || end < 0) throw new Error('Évaluation introuvable dans la copie du moteur.')
  writeFileSync(variant, original.slice(0, start) + `  function evaluate(pos) {
    let score = 0;
    for (const piece of pos.b) if (piece) score += (isW(piece) ? 1 : -1) * VAL[piece.toLowerCase()];
    return pos.turn === 'w' ? score : -score;
  }
\n` + original.slice(end))
  await Promise.all(levels.map(elo => new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: elo })
    worker.on('error', reject)
    worker.on('message', console.log)
    worker.on('exit', code => code === 0 ? resolve() : reject(new Error(`Code ${code} au niveau ${elo}`)))
  })))
} else {
  const { default: material } = await import(variant)
  const elo = workerData
  const output = new URL(`${elo}.jsonl`, directory)
  const recorded = new Set(existsSync(output) ? readFileSync(output, 'utf8').trim().split('\n').filter(Boolean).map(row => JSON.parse(row).index) : [])
  for (let index = 0; index < gamesPerLevel; index++) {
    if (recorded.has(index)) continue
    const pair = index >> 1
    const openingIndex = (pair * 29 + 11) % openings.length
    const side = index % 2 ? 'b' : 'w'
    const engines = side === 'w' ? { w: engine, b: material } : { w: material, b: engine }
    const seed = Math.imul(pair + 401, 0x38ceeb)
    const result = playInternal(openings[openingIndex], elo, elo, seed, '256', 300, engines)
    appendFileSync(output, JSON.stringify({ elo, index, openingIndex, fullSide: side, ...result }) + '\n')
  }
  parentPort.postMessage(`${elo} : ${gamesPerLevel} parties évaluation complète / matériel seul`)
}
