// Livre d'ouvertures humain, construit à partir de parties Lichess par calibration/automate/humain/livre.mjs.
// Hors des positions couvertes par livre.json, l'Automate reprend la recherche.
import engine, { type Move, type Position } from './engine'
import data from './livre.json'

type BookData = { version: number; plies: number; bands: number[]; positions: Record<string, Record<string, number[]>> }
const book = data as BookData

// Repères approximatifs pour pondérer les tranches Lichess du livre.
const LICHESS_POINTS: [number, number][] = [[400, 700], [1000, 1250], [1500, 1700], [2000, 2100]]

export function lichessEquivalent(elo: number) {
  const points = LICHESS_POINTS
  if (elo <= points[0][0]) return points[0][1]
  for (let index = 1; index < points.length; index++) {
    const [x1, y1] = points[index]
    const [x0, y0] = points[index - 1]
    if (elo <= x1) return y0 + (y1 - y0) * (elo - x0) / (x1 - x0)
  }
  return points[points.length - 1][1]
}

const uci = (move: Move) => engine.sqName(move.from) + engine.sqName(move.to) + (move.promo ?? '')

// Même clé que livre.mjs : placement, trait, roques, case en passant seulement si la prise est jouable.
export function bookKey(position: Position) {
  const ranks = Array.from({ length: 8 }, (_, index) => {
    const offset = (7 - index) * 16
    return position.b.slice(offset, offset + 8).map(piece => piece ?? '_').join('').replace(/_+/g, run => String(run.length))
  })
  const castle = (['K', 'Q', 'k', 'q'] as const).filter(right => position.castle[right]).join('') || '-'
  const ep = position.ep >= 0 && engine.legal(position).some(move => move.flag === 'e') ? engine.sqName(position.ep) : '-'
  return `${ranks.join('/')} ${position.turn} ${castle} ${ep}`
}

export type BookCandidate = { move: Move; weight: number }

/** Coups du livre pondérés pour un niveau. undefined si la position est trop rare à ce niveau. */
export function bookCandidates(position: Position, elo: number, minimum = 6): BookCandidate[] | undefined {
  if ((position.full - 1) * 2 + (position.turn === 'b' ? 1 : 0) >= book.plies) return
  const entry = book.positions[bookKey(position)]
  if (!entry) return
  const target = lichessEquivalent(elo)
  const bandWeights = book.bands.map(band => Math.exp(-(((band - target) / 200) ** 2)))
  const legal = engine.legal(position)
  const candidates: BookCandidate[] = []
  for (const [code, counts] of Object.entries(entry)) {
    const move = legal.find(item => uci(item) === code)
    if (!move) continue
    const weight = counts.reduce((total, count, index) => total + count * bandWeights[index], 0)
    if (weight > 0) candidates.push({ move, weight })
  }
  const total = candidates.reduce((sum, candidate) => sum + candidate.weight, 0)
  return total >= minimum ? candidates.sort((a, b) => b.weight - a.weight) : undefined
}

export function drawBookMove(candidates: BookCandidate[], random: () => number) {
  let roll = random() * candidates.reduce((sum, candidate) => sum + candidate.weight, 0)
  for (const candidate of candidates) if ((roll -= candidate.weight) <= 0) return candidate
  return candidates[candidates.length - 1]
}
