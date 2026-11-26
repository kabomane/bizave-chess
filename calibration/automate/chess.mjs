import engine from './snapshot/engine.js'
import { botLevel } from './snapshot/config.ts'

export const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
export const uci = move => engine.sqName(move.from) + engine.sqName(move.to) + (move.promo ?? '')
export { botLevel, engine }

export function seededRandom(seed) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let value = Math.imul(state ^ (state >>> 15), state | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

export function fen(position) {
  const ranks = Array.from({ length: 8 }, (_, index) => {
    const offset = (7 - index) * 16
    return position.b.slice(offset, offset + 8).map(piece => piece ?? '_').join('').replace(/_+/g, run => String(run.length))
  })
  const castle = Object.keys(position.castle).filter(right => position.castle[right]).join('') || '-'
  const ep = position.ep < 0 ? '-' : engine.sqName(position.ep)
  return `${ranks.join('/')} ${position.turn} ${castle} ${ep} ${position.half} ${position.full}`
}

export function recordPosition(position, repetitions) {
  const key = engine.key(position)
  const count = 1 + (repetitions.get(key) ?? 0)
  repetitions.set(key, count)
  return count
}

export function ending(position, count, legal) {
  if (!legal.length) return engine.inCheck(position)
    ? { result: position.turn === 'w' ? '0-1' : '1-0', reason: 'mat' }
    : { result: '1/2-1/2', reason: 'pat' }
  if (count >= 3) return { result: '1/2-1/2', reason: 'répétition' }
  if (position.half >= 100) return { result: '1/2-1/2', reason: '50 coups' }
  if (engine.insufficient(position)) return { result: '1/2-1/2', reason: 'matériel' }
}

export function openingGame(opening) {
  const position = engine.fromFEN(startFen)
  const repetitions = new Map()
  recordPosition(position, repetitions)
  for (const code of opening.moves) {
    const move = engine.legal(position).find(candidate => uci(candidate) === code)
    if (!move) throw new Error(`Ouverture invalide ${opening.name} ${code}`)
    engine.make(position, move)
    recordPosition(position, repetitions)
  }
  return { position, repetitions, moves: [...opening.moves] }
}

export function playInternal(opening, white, black, seed, budget, maxPly, engines = { w: engine, b: engine }, resume) {
  const { position, repetitions, moves } = openingGame(resume ? { ...opening, moves: resume.moves } : opening)
  const configs = { w: botLevel(white), b: botLevel(black) }
  const target = { w: white, b: black }
  const random = { w: seededRandom(seed ^ 0x2dfa63c1), b: seededRandom(seed ^ 0x6dfbbe19) }
  const counts = resume ? { ...resume.counts } : { w: 0, b: 0 }
  const depths = resume ? { ...resume.depths } : { w: 0, b: 0 }
  const nodes = resume ? { ...resume.nodes } : { w: 0, b: 0 }
  // The copied chooser draws twice on every successful move, in both selection branches.
  for (const side of ['w', 'b']) for (let index = 0; index < counts[side] * 2; index++) random[side]()
  let count = repetitions.get(engine.key(position))
  while (true) {
    const legal = engine.legal(position)
    const end = ending(position, count, legal)
    if (end || moves.length >= maxPly) return { ...(end ?? { result: '*', reason: 'plafond' }), moves, depths, counts, nodes }
    const side = position.turn
    const maxNodes = budget === 'jeu' ? 2_000 + Math.max(0, target[side] - 1000) * 10
      : Number(budget) + Math.round((target[side] - 200) / 10)
    const answer = engines[side].choose(position, configs[side], { maxNodes, random: random[side] })
    const move = legal.find(candidate => candidate.from === answer?.move.from && candidate.to === answer.move.to && candidate.promo === answer.move.promo)
    if (!move) throw new Error(`Coup illégal produit au demi-coup ${moves.length + 1}`)
    counts[side]++
    depths[side] += answer.depth
    nodes[side] += answer.nodes
    moves.push(uci(move))
    engine.make(position, move)
    count = recordPosition(position, repetitions)
  }
}
