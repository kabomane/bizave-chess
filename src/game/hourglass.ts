import type { Color } from '../chess/engine'

export type Hourglass = { remaining: Record<Color, number>; side: Color; since: number }
export const otherSide = (side: Color): Color => side === 'w' ? 'b' : 'w'
export const createHourglass = (at: number): Hourglass => ({ remaining: { w: 300_000, b: 300_000 }, side: 'w', since: at })
export const hourglassDeadline = (clock: Hourglass) => clock.since + clock.remaining[clock.side]

export function hourglassAt(clock: Hourglass, at: number) {
  const { side, remaining, since } = clock
  const spent = Math.min(remaining[side], Math.max(0, at - since))
  return { ...remaining, [side]: remaining[side] - spent, [otherSide(side)]: remaining[otherSide(side)] + spent }
}

export function switchHourglass(clock: Hourglass, at: number): Hourglass {
  return { remaining: hourglassAt(clock, at), side: otherSide(clock.side), since: Math.max(at, clock.since) }
}
