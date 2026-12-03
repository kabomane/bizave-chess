import type { ReactNode } from 'react'
import type { PieceType } from '../chess/engine'
import { BACK_RANK, FILES } from '../game/config'
import type { Lineup, Piece } from '../game/model'
import { PieceArt, Section } from './primitives'

export function ArmyStrip({ title, action, lineup, pieces, king, children, className }: {
  title: string
  action?: { label: string; onOpen: () => void }
  lineup: Lineup
  pieces: Piece[]
  king?: Piece
  children: ReactNode
  className?: string
}) {
  const byId = new Map(pieces.map(piece => [piece.id, piece]))

  function rank(types: string, row: '1' | '2') {
    return [...types].map((letter, file) => {
      const type = letter as PieceType
      const square = FILES[file] + row
      const piece = type === 'k' ? king : byId.get(lineup[square] ?? -1)
      return <PieceArt key={square} type={type} variant={piece?.variant} ghost={type !== 'k' && !piece} />
    })
  }

  const contents = <>
    <div className="rank">{rank('pppppppp', '2')}</div>
    <div className="rank mt-0.5">{rank(BACK_RANK, '1')}</div>
    <div className="foot">{children}</div>
  </>
  const card = 'card armystrip w-full text-left'

  return <div className={className}>
    <Section title={title}>{action && <button type="button" onClick={action.onOpen}>{action.label}</button>}</Section>
    {action ? <button className={card + ' tap'} type="button" onClick={action.onOpen}>{contents}</button>
      : <div className={card}>{contents}</div>}
  </div>
}
