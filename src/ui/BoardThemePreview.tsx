import type { PieceType } from '../chess/engine'
import { BOARD_THEMES, type BoardTheme } from '../game/boardThemes'
import { BACK_RANK } from '../game/config'
import { PieceArt } from './primitives'

export function BoardThemePreview({ theme, pieces = false }: { theme: BoardTheme; pieces?: boolean }) {
  return <div className="board-theme-preview" role="img" aria-label={BOARD_THEMES[theme].name + ' sur les quatre rangées du bas'}>
    {Array.from({ length: 64 }, (_, index) => {
      const row = Math.floor(index / 8)
      const file = index % 8
      const type = row === 0 || row === 7 ? BACK_RANK[file] as PieceType : row === 1 || row === 6 ? 'p' : null
      return <div key={index} className={'board-theme-square' + ((row + file) % 2 ? ' d' : '')} data-board-theme={row >= 4 ? theme : undefined}>
        {pieces && type && <PieceArt type={type} color={row >= 4 ? 'w' : 'b'} />}
      </div>
    })}
  </div>
}
