import engine, { type Color, type Position } from '../chess/engine'
import { rollBotBoardTheme } from './boardThemes'
import { rollBotTiles } from './boardTiles'
import { rollVariant } from './config'

export function rollBotAppearance(board: Position['b'], color: Color, random: () => number) {
  const special = random() < .40
  const variants = board.map(piece => special && piece && engine.isW(piece) === (color === 'w') && random() < .20
    ? rollVariant(random) : null)
  return { special, variants, theme: rollBotBoardTheme(random), tiles: rollBotTiles(color, random) }
}
