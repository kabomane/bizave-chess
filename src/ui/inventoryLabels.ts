import type { Piece } from '../game/model'

export function inventoryLabels(pieces: readonly Piece[]) {
  const groups = new Map<string, number[]>()
  for (const piece of pieces) {
    const key = piece.type + ':' + piece.variant
    const group = groups.get(key)
    if (group) group.push(piece.id)
    else groups.set(key, [piece.id])
  }
  const labels = new Map<number, string>()
  for (const group of groups.values()) {
    if (group.length < 2) continue
    group.sort((a, b) => a - b).forEach((id, index) => labels.set(id, 'Exemplaire ' + (index + 1)))
  }
  return labels
}
