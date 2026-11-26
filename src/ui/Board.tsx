import { useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import engine, { type Color, type Move, type PieceType } from '../chess/engine'
import { castleRookMove } from '../chess/moveSquares'
import { FILES, NAMES, VARIANTS } from '../game/config'
import type { Game, Piece } from '../game/model'
import { tileLabel, tileSurface } from './BoardTile'
import { PieceArt } from './primitives'

export function squareVariant(game: Game, pieces: Map<number, Piece>, square: number) {
  const letter = game.pos.b[square]
  const mine = !!letter && engine.isW(letter) === (game.me === 'w')
  if (!mine) return game.fv[square] ?? 'bois'
  if (letter.toLowerCase() === 'k') return game.kingFinish?.variant ?? 'bois'
  const entry = game.ids[square]
  if (!entry) return 'bois'
  return 'promo' in entry ? entry.variant : pieces.get(entry.id)?.variant ?? 'bois'
}

export function pieceMotion(last: Pick<Move, 'from' | 'to' | 'flag'>, square: number, orientation: Color) {
  const rook = castleRookMove(last)
  const from = last.to === square ? last.from : rook?.to === square ? rook.from : undefined
  if (from === undefined) return
  const direction = orientation === 'w' ? 1 : -1
  return { '--from-file': direction * ((from & 7) - (square & 7)),
    '--from-rank': direction * ((square >> 4) - (from >> 4)) } as CSSProperties
}

type Drag = { id: number; square: number; wasSelected: boolean; canDrag: boolean; x: number; y: number }
type Motion = { square: number; hover: number | null; x: number; y: number }

export function Board({ game, pieces, blocked, move }: {
  game: Game; pieces: Piece[]; blocked: boolean; move: (choices: Move[]) => void
}) {
  const board = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  const openingPly = useRef(game.moves.length)
  const skipAnimation = useRef<number | null>(null)
  const [choice, choose] = useState<{ square: number; ply: number } | null>(null)
  const [motion, setMotion] = useState<Motion | null>(null)
  const [focused, setFocused] = useState(52)
  const { pos } = game
  const white = game.me === 'w'
  const turn = pos.turn === game.me
  const ply = game.moves.length
  const selected = choice?.ply === ply && turn ? choice.square : null
  const legal = useMemo(() => turn ? engine.legal(structuredClone(pos)) : [], [pos, turn])
  const byId = useMemo(() => new Map(pieces.map(piece => [piece.id, piece])), [pieces])
  const targets = legal.filter(candidate => candidate.from === selected)
  const checked = engine.inCheck(pos) ? pos.kings[pos.turn] : -1

  const squareAt = (row: number, col: number) => (white ? 7 - row : row) * 16 + (white ? col : 7 - col)
  const own = (square: number) => !!pos.b[square] && engine.isW(pos.b[square]!) === white

  function hit(x: number, y: number) {
    const rect = board.current?.getBoundingClientRect()
    if (!rect || x < rect.left || x >= rect.right || y < rect.top || y >= rect.bottom) return null
    return squareAt(Math.floor((y - rect.top) * 8 / rect.height), Math.floor((x - rect.left) * 8 / rect.width))
  }

  function activate(square: number, dragged = false) {
    if (blocked || !turn) return
    const options = targets.filter(candidate => candidate.to === square)
    if (options.length) {
      if (dragged && options.length === 1) skipAnimation.current = ply + 1
      move(options)
      return
    }
    choose(own(square) && square !== selected ? { square, ply } : null)
  }

  function pointerDown(event: PointerEvent<HTMLDivElement>) {
    if (blocked || !turn || event.button !== 0 || drag.current) return
    const square = hit(event.clientX, event.clientY)
    if (square === null) return
    const canDrag = own(square)
    drag.current = { id: event.pointerId, square, canDrag, wasSelected: square === selected, x: event.clientX, y: event.clientY }
    if (canDrag) choose({ square, ply })
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function pointerMove(event: PointerEvent<HTMLDivElement>) {
    const active = drag.current
    if (!active?.canDrag || active.id !== event.pointerId) return
    const x = event.clientX - active.x
    const y = event.clientY - active.y
    if (!motion && Math.hypot(x, y) < 5) return
    setMotion({ square: active.square, hover: hit(event.clientX, event.clientY), x, y })
  }

  function pointerUp(event: PointerEvent<HTMLDivElement>) {
    const active = drag.current
    if (!active || event.pointerId !== active.id) return
    drag.current = null
    const didDrag = active.canDrag && Math.hypot(event.clientX - active.x, event.clientY - active.y) >= 5
    setMotion(null)
    if (blocked || !turn) return
    const destination = hit(event.clientX, event.clientY)
    if (destination === null) return
    if (didDrag) {
      const options = legal.filter(candidate => candidate.from === active.square && candidate.to === destination)
      if (options.length) {
        if (options.length === 1) skipAnimation.current = ply + 1
        move(options)
      }
    } else if (active.canDrag) {
      choose(active.wasSelected ? null : { square: active.square, ply })
    } else {
      activate(destination)
    }
  }

  function keyboard(event: KeyboardEvent<HTMLButtonElement>, row: number, col: number) {
    const directions: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }
    const direction = directions[event.key]
    if (!direction) return
    event.preventDefault()
    const limit = (value: number) => Math.max(0, Math.min(7, value))
    const next = limit(row + direction[0]) * 8 + limit(col + direction[1])
    setFocused(next)
    board.current?.querySelector<HTMLButtonElement>('[data-cell="' + next + '"]')?.focus()
  }

  function animate(square: number) {
    const last = game.last
    if (!last || ply <= openingPly.current || ply === skipAnimation.current) return
    return pieceMotion(last, square, game.me)
  }

  return <div id="board" ref={board} className="board" role="group" aria-label="Échiquier" data-color={game.me}
    onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onLostPointerCapture={() => { drag.current = null; setMotion(null) }}>
    {Array.from({ length: 64 }, (_, index) => {
      const row = Math.floor(index / 8)
      const col = index % 8
      const square = squareAt(row, col)
      const letter = pos.b[square]
      const color: Color = letter && !engine.isW(letter) ? 'b' : 'w'
      const type = letter?.toLowerCase() as PieceType | undefined
      const variant = squareVariant(game, byId, square)
      const tile = game.tiles?.board[square] ?? game.botTiles?.[square]
      const target = targets.find(candidate => candidate.to === square)
      const last = game.last?.from === square || game.last?.to === square
      const active = motion?.square === square
      const animation = animate(square)
      const classes = ['sq', ((square >> 4) + (square & 7)) % 2 === 0 && 'd', last && 'last',
        selected === square && 'sel', checked === square && 'chk', target && (target.captured ? 'cap' : 'dot'), motion?.hover === square && 'hover'].filter(Boolean).join(' ')
      const colorName = (color === 'w' ? 'blanc' : 'noir') + (type === 'q' || type === 'r' ? (color === 'w' ? 'he' : 'e') : '')
      const label = [engine.sqName(square), type ? NAMES[type] + ' ' + colorName : 'case vide',
        variant !== 'bois' ? VARIANTS[variant].name : '', tile ? 'Dalle ' + tileLabel(tile) : '', target ? target.captured ? 'capture possible' : 'coup légal' : '',
        checked === square ? 'en échec' : ''].filter(Boolean).join(' · ')
      return <button type="button" className={classes} data-cell={index} data-square={engine.sqName(square)} key={square} tabIndex={focused === index ? 0 : -1}
        data-board-theme={row >= 4 ? game.boardTheme : game.botBoardTheme} {...tileSurface(tile)}
        aria-label={label} aria-pressed={selected === square} onKeyDown={event => keyboard(event, row, col)}
        onClick={event => { if (event.detail === 0) activate(square) }}>
        {col === 0 && <span className="cr" aria-hidden="true">{(square >> 4) + 1}</span>}
        {row === 7 && <span className="cf" aria-hidden="true">{FILES[square & 7]}</span>}
        {type && <span
          key={animation ? ply : 'rest'}
          className={'piece' + (active ? ' drag' : animation ? ' sliding' : '')}
          style={active ? { transform: `translate(${motion.x}px, ${motion.y}px)` } : animation}>
          <PieceArt type={type} color={color} variant={variant} />
        </span>}
      </button>
    })}
  </div>
}
