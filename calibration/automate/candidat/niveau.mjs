import { botLevel } from '../snapshot/config.ts'

const ramp = (elo, start, end) => Math.min(1, Math.max(0, (elo - start) / (end - start)))
const depthRamps = [[200, 600], [525, 875], [900, 1300], [1250, 1750], [1600, 2000]]
const roundSample = (value, random) => Math.floor(value) + Number(random() < value % 1)

export function candidateLevel(elo, random, style) {
  const baseline = botLevel(elo)
  if (style === 'base') return baseline
  const depth = roundSample(1 + depthRamps.reduce((total, [start, end]) => total + ramp(elo, start, end), 0), random)
  const q = roundSample(2 * ramp(elo, 300, 550) + 2 * ramp(elo, 675, 1000) + 4 * ramp(elo, 1075, 1550), random)
  if (style === 'lisse') return { ...baseline, depth, q }
  if (style !== 'tirage') throw new Error(`Profil inconnu ${style}`)
  const t = ramp(elo, 200, 2000)
  return { ...baseline, depth, q, temp: Math.round(140 * .028 ** t) + 2, rate: Math.round(.32 * (1 - t) ** 2 * 1000) / 1000 }
}
