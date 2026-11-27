// Copie du profil humain de src/chess/automate.ts + src/chess/book.ts, sans import depuis src/.
// Toute modification de l'un doit être reportée dans l'autre (verifier.mjs contrôle la cohérence).
import { readFileSync } from 'node:fs'
import engine from './engine.js'
import { decorationPreference } from './preferences.mjs'

export const MIN_ELO = 400
export const MAX_ELO = 2000
export const STEP = 200
export const pairs = Array.from({ length: (MAX_ELO - MIN_ELO) / STEP }, (_, index) => MIN_ELO + index * STEP)
const ramp = (elo, start, end) => Math.min(1, Math.max(0, (elo - start) / (end - start)))
const roundSample = (value, random) => Math.floor(value) + Number(random() < value % 1)
const interpolate = (points, x) => {
  if (x <= points[0][0]) return points[0][1]
  for (let index = 1; index < points.length; index++) {
    const [x1, y1] = points[index], [x0, y0] = points[index - 1]
    if (x <= x1) return y0 + (y1 - y0) * (x - x0) / (x1 - x0)
  }
  return points.at(-1)[1]
}

let niveaux = JSON.parse(readFileSync(new URL('./niveaux.json', import.meta.url), 'utf8'))
let livre = JSON.parse(readFileSync(new URL('./data/livre.json', import.meta.url), 'utf8'))
/** Le banc peut tester une table ou un livre candidats sans toucher aux fichiers. */
export function useTables({ points, book } = {}) {
  if (points) niveaux = { ...niveaux, points }
  if (book) livre = book
}

export const strength = elo => interpolate(niveaux.points, elo)

export function automateLevel(elo, random) {
  const t = strength(elo)
  const nominal = MIN_ELO + t * (MAX_ELO - MIN_ELO)
  const expert = ramp(t, .80, 1)
  const depth = roundSample(1 + ramp(nominal, 400, 800) + ramp(nominal, 700, 1200) + ramp(nominal, 1100, 1600) +
    ramp(nominal, 1500, 2000) + 2 * expert, random)
  const q = roundSample(.55 + 3.45 * ramp(nominal, 400, 900), random)
  const reply = ramp(nominal, 900, 1250)
  const blind = reply === 1 || (reply > 0 && random() < reply) ? 2 : 1
  return {
    human: true, depth, q,
    temp: Math.round((60 * .12 ** t + 4) * (1 - .28 * expert)),
    miss: Math.round(.65 * (.38 * (1 - t) ** 1.4 + .03) * 1000) / 1000,
    blind,
    natural: Math.round((1 - .6 * t) * 100) / 100,
    rate: 0, margin: 0, time: 0,
  }
}

export function automateBudget(elo) {
  const t = strength(elo)
  return Math.round(4_000 + 96_000 * t + 45_000 * ramp(t, .80, 1) ** 2)
}

export function naturalPrior(lastTo = -1) {
  return (position, move) => {
    const type = move.piece.toLowerCase(), white = position.turn === 'w'
    const ply = (position.full - 1) * 2 + (white ? 0 : 1)
    const rank = square => white ? square >> 4 : 7 - (square >> 4)
    const file = square => square & 7
    let bonus = 0
    if (move.captured) bonus += 20
    if (move.captured && move.to === lastTo) bonus += 25
    if (move.flag === 'k' || move.flag === 'q') bonus += 30
    if (ply < 20) {
      if ((type === 'n' || type === 'b') && rank(move.from) === 0) bonus += 20
      if (type === 'p' && (file(move.from) === 3 || file(move.from) === 4)) bonus += 15
      if (type === 'n' && (file(move.to) === 0 || file(move.to) === 7)) bonus -= 25
      if (type === 'p' && (file(move.from) === 0 || file(move.from) === 7)) bonus -= 20
      if (type === 'q') bonus -= 15
      if (type === 'k' && !move.flag) bonus -= 30
    }
    return bonus
  }
}

// ---- Livre (copie de src/chess/book.ts) ----
const LICHESS_POINTS = [[400, 700], [1000, 1250], [1500, 1700], [2000, 2100]] // HYPOTHÈSE À VÉRIFIER
export const lichessEquivalent = elo => interpolate(LICHESS_POINTS, elo)
export const fromLichess = rating => interpolate(LICHESS_POINTS.map(([game, lichess]) => [lichess, game]), rating)
const uci = move => engine.sqName(move.from) + engine.sqName(move.to) + (move.promo ?? '')

export function bookKey(position) {
  const ranks = Array.from({ length: 8 }, (_, index) => {
    const offset = (7 - index) * 16
    return position.b.slice(offset, offset + 8).map(piece => piece ?? '_').join('').replace(/_+/g, run => String(run.length))
  })
  const castle = ['K', 'Q', 'k', 'q'].filter(right => position.castle[right]).join('') || '-'
  const ep = position.ep >= 0 && engine.legal(position).some(move => move.flag === 'e') ? engine.sqName(position.ep) : '-'
  return `${ranks.join('/')} ${position.turn} ${castle} ${ep}`
}

export function bookCandidates(position, elo, minimum = 6) {
  if ((position.full - 1) * 2 + (position.turn === 'b' ? 1 : 0) >= livre.plies) return
  const entry = livre.positions[bookKey(position)]
  if (!entry) return
  const target = lichessEquivalent(elo)
  const bandWeights = livre.bands.map(band => Math.exp(-(((band - target) / 200) ** 2)))
  const legal = engine.legal(position)
  const candidates = []
  for (const [code, counts] of Object.entries(entry)) {
    const move = legal.find(item => uci(item) === code)
    if (!move) continue
    const weight = counts.reduce((total, count, index) => total + count * bandWeights[index], 0)
    if (weight > 0) candidates.push({ move, weight })
  }
  const total = candidates.reduce((sum, candidate) => sum + candidate.weight, 0)
  return total >= minimum ? candidates.sort((a, b) => b.weight - a.weight) : undefined
}

function drawBookMove(candidates, random) {
  let roll = random() * candidates.reduce((sum, candidate) => sum + candidate.weight, 0)
  for (const candidate of candidates) if ((roll -= candidate.weight) <= 0) return candidate
  return candidates.at(-1)
}

/** Même enchaînement que l'application : livre, puis recherche humaine, puis préférences inchangées. */
export function automateMove(position, elo, randoms, decorations, lastTo = -1, stats) {
  const prefer = decorations && decorationPreference(decorations, randoms.cosmetic)
  const candidates = bookCandidates(position, elo)
  if (candidates) {
    if (stats) stats.book++
    const drawn = drawBookMove(candidates, randoms.book)
    const alternatives = candidates.filter(candidate => candidate !== drawn && candidate.weight >= drawn.weight / 2).map(candidate => candidate.move)
    const preferred = alternatives.length ? prefer?.(position, drawn.move, alternatives) : undefined
    if (preferred && engine.confirmBookPreference(position, drawn.move, preferred, automateBudget(elo))) {
      if (stats) stats.changes++
      return preferred
    }
    return drawn.move
  }
  const result = engine.choose(position, automateLevel(elo, randoms.level), {
    maxNodes: automateBudget(elo), random: randoms.move, prefer, prior: naturalPrior(lastTo),
  })
  if (stats && result) { stats.depth += result.depth; stats.searched++; if (result.moveWithoutPreference !== result.move) stats.changes++ }
  return result?.move
}
