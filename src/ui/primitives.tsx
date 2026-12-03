import type { ReactNode } from 'react'
import { icons } from '../assets/sprite'
import type { Color, PieceType } from '../chess/engine'
import { cost, NAMES, VARIANTS, type Bot, type Variant } from '../game/config'
import type { History, Marker } from '../game/model'

export function Icon({ name, className = 'ico' }: { name: keyof typeof icons; className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" aria-hidden="true">{icons[name]}</svg>
}

export function Coin() {
  return <svg className="coin" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.6" /><path d="M8 4.7 11.3 8 8 11.3 4.7 8z" /></svg>
}

export function Price({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <span className={'price num ' + className}><Coin />{children}</span>
}

export function PieceArt({ type, color = 'w', variant = 'bois', size = '', ghost = false }: {
  type: PieceType; color?: Color; variant?: Variant; size?: 's' | 'm' | 'l' | 'xl' | ''; ghost?: boolean
}) {
  return <span className={`pi ${size}${ghost ? ' ghost' : ''}`} aria-hidden="true">
    <svg className={`pc off ${color} v-${variant}`} viewBox="0 0 1 1"><use href={`#${color}${type}`} width="1" height="1" /></svg>
  </span>
}

export function PieceStack({ pieces, color }: { pieces: Marker[]; color: Color }) {
  const groups = new Map<string, Marker & { count: number }>()
  for (const piece of pieces) {
    const key = piece.t + ':' + piece.v
    const group = groups.get(key) ?? { ...piece, count: 0 }
    group.count++
    groups.set(key, group)
  }
  return [...groups.entries()].sort(([, a], [, b]) => cost(b.t, b.v) - cost(a.t, a.v)).map(([key, piece]) =>
    <span className="stack" key={key} title={`${piece.count} × ${NAMES[piece.t]} · ${VARIANTS[piece.v].name}`}>
      <PieceArt type={piece.t} variant={piece.v} color={color} />
      {piece.count > 1 && <i className="n num">{piece.count}</i>}
    </span>)
}

export function Seal({ bot, small }: { bot: Bot; small?: boolean }) {
  return <div className={`seal l${bot.tier}${small ? ' s' : ''}`} title={bot.name + ' · ' + bot.elo + ' Elo'}><span>{bot.elo}</span></div>
}

export const signed = (value: number) => (value < 0 ? '−' : '+') + String(Math.abs(value)).replace('.', ',')
export const balance = (value: number) => value === Infinity ? '∞' : value < 0 ? '−' + Math.abs(value) : String(value)
export const percent = (value: number) => '+' + value + ' %'
export const malusText = (percent: number) => '−' + percent.toLocaleString('fr-FR') + ' %'
export function duration(ms: number) {
  const minutes = Math.floor(ms / 60_000)
  const hours = Math.floor(minutes / 60)
  return hours ? hours + ' h ' + String(minutes % 60).padStart(2, '0') : minutes + ' min'
}

export function HistoryRow({ entry, onOpen }: { entry: History; onOpen?: () => void }) {
  const date = new Date(entry.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
  const content = <>
    <span className={`res ${entry.result}`}>{{ win: 'V', loss: 'D', draw: 'N' }[entry.result]}</span>
    <div className="grow">
      <div className="font-medium">{entry.kind === 'clandestineActive' ? 'Clandestine' : entry.bot} <span className="muted num font-normal">{entry.elo}</span></div>
      <div className="s">{entry.why} · {date}{entry.dElo != null && <> · <span className={entry.dElo < 0 ? 'neg' : ''}>{signed(entry.dElo)} Elo</span></>}</div>
    </div>
    <b className={entry.net < 0 ? 'num neg' : 'num'}>{signed(entry.net)}</b>
  </>
  return onOpen ? <button className="row" type="button" onClick={onOpen}>{content}</button> : <div className="row">{content}</div>
}

export function Section({ title, children }: { title: string; children?: ReactNode }) {
  return <div className="sec"><h3>{title}</h3>{children}</div>
}

export const formatCoins = (value: number | bigint) => value.toLocaleString('fr-FR')

export function ActionError({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <p className={'action-error ' + className} role="alert">{children}</p>
}
