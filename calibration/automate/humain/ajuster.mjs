import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { MAX_ELO, MIN_ELO, pairs, STEP, strength, useTables } from './automate.mjs'

const { values } = parseArgs({ options: {
  input: { type: 'string', default: 'ecarts' }, table: { type: 'string' },
  out: { type: 'string', default: 'niveaux-candidat.json' }, blend: { type: 'string', default: '1' },
  span: { type: 'string', default: String(MAX_ELO - MIN_ELO) },
} })
if (values.table) useTables({ points: JSON.parse(readFileSync(values.table, 'utf8')).points })
const blend = Number(values.blend)
if (!(blend > 0 && blend <= 1)) throw new Error('--blend doit être compris entre 0 et 1.')
const requestedSpan = Number(values.span)
if (!(requestedSpan > 0) || !Number.isFinite(requestedSpan)) throw new Error('--span doit être positif.')

const output = new URL('../results/humain/', import.meta.url)
const runs = [...new Set(values.input.split(','))]
const seeds = new Set()
for (const run of runs) {
  const { runSeed } = JSON.parse(readFileSync(new URL(`${run}/run.json`, output), 'utf8'))
  if (seeds.has(runSeed)) throw new Error('Les séries combinées doivent avoir des graines différentes.')
  seeds.add(runSeed)
}
const targetScore = 1 / (1 + 10 ** (-STEP / 400))
const expectedGap = score => 400 * Math.log10(score / (1 - score))
const rows = []
let measured = 0
const scale = [{ strength: strength(MIN_ELO), measured }]
for (const low of pairs) {
  const games = runs.flatMap(run => {
    const file = new URL(`${run}/${low}.jsonl`, output)
    if (!existsSync(file)) throw new Error(`Écart ${low}→${low + STEP} absent dans ${run}.`)
    const sample = readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map(line => JSON.parse(line))
    if (sample.length < 40) throw new Error(`Échantillon incomplet pour ${low}→${low + STEP} dans ${run}.`)
    return sample
  })
  const completed = games.filter(game => game.result !== '*')
  if (games.length < 40 || completed.length < .95 * games.length) throw new Error(`Échantillon incomplet pour ${low}→${low + STEP}.`)
  const points = completed.map(game => game.result === '1/2-1/2' ? .5 : (game.result === '1-0') === (game.high === 'w') ? 1 : 0)
  const total = points.reduce((sum, point) => sum + point, 0)
  const score = total / points.length
  // Four prior games reduce the swing from narrow samples and perfect scores.
  const adjustedGap = expectedGap((total + 4 * targetScore) / (points.length + 4))
  measured += Math.max(15, adjustedGap)
  scale.push({ strength: strength(low + STEP), measured })
  rows.push({ low, games: games.length, unfinished: games.length - completed.length, score, gap: Math.round(adjustedGap) })
}

function atMeasured(value) {
  const upper = scale.findIndex(point => point.measured >= value)
  if (upper <= 0) return (upper === 0 ? scale[0] : scale.at(-1)).strength
  const a = scale[upper - 1], b = scale[upper]
  return a.strength + (b.strength - a.strength) * (value - a.measured) / (b.measured - a.measured)
}

// When the measured range is wider than the displayed range, strengthen the floor and keep the expert ceiling.
const span = Math.min(measured, requestedSpan)
const floor = measured - span
const points = []
for (let elo = MIN_ELO; elo <= MAX_ELO; elo += 50) {
  const adjusted = atMeasured(floor + (elo - MIN_ELO) * span / (MAX_ELO - MIN_ELO))
  points.push([elo, Math.round((blend * adjusted + (1 - blend) * strength(elo)) * 10000) / 10000])
}
writeFileSync(new URL(values.out, output), JSON.stringify({ version: 1, source: values.input, points, measurements: rows }) + '\n')
for (const row of rows) console.log(`${row.low}→${row.low + STEP} · ${row.games} parties · ${(100 * row.score).toFixed(1)} % · Δ estimé ${row.gap}`)
console.log(`Amplitude mesurée ≈ ${Math.round(measured)} Elo. Cible par paire : ${(100 * targetScore).toFixed(1)} %.`)
