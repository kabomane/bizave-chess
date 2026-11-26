import { useState } from 'react'
import { cost, isCollection, LIMIT, NAMES, PLURAL, TYPES, VARIANTS, type ArmyType } from '../game/config'
import { deployable, equippedKing, inventoryValue, kingFinishes, reserve } from '../game/economy'
import { Header, useApp } from '../ui/context'
import { FullScreen } from '../ui/FullScreen'
import { KingPicker } from '../ui/KingPicker'
import { PieceArt, Price, Section } from '../ui/primitives'

export function Army() {
  const { save, go, pieceLabels } = useApp()
  const [type, select] = useState<ArmyType | null>(null)
  const [editingKing, editKing] = useState(false)
  const king = equippedKing(save)
  const finishes = kingFinishes(save)
  const available = reserve(save).sort((a, b) => cost(b.type, b.variant) - cost(a.type, a.variant) || a.id - b.id)
  const collection = available.filter(piece => isCollection(piece.variant))
  const instances = type ? available.filter(piece => piece.type === type) : []
  return <>
    <Header><h1 className="title">Armée</h1></Header>
    <div className="armyhead">
      <div><b className="num">{deployable(save)}<small> / 15</small></b><span>pièces déployables</span></div>
      <div><b className="num">{inventoryValue(available)}</b><span>valeur de la réserve</span></div>
    </div>
    <div className="desktop-split army-layout">
      <div>
        <div className="tiles">
          <button className="card tile" type="button" onClick={() => editKing(true)}>
            {!!finishes.length && <i className="dot" />}
            <PieceArt type="k" variant={king?.variant} /><div className="n">Roi</div>
            <div className="c">{king ? VARIANTS[king.variant].name : 'Standard'}</div>
          </button>
          {TYPES.map(type => {
            const pieces = available.filter(piece => piece.type === type)
            return <button className="card tile" key={type} onClick={() => select(type)}>
              {pieces.some(piece => isCollection(piece.variant)) && <i className="dot" />}
              <PieceArt type={type} variant={pieces[0]?.variant} ghost={!pieces.length} />
              <div className="n">{pieces.length > 1 ? PLURAL[type] : NAMES[type]}</div><div className="c"><b className="num">{pieces.length}</b> en réserve</div>
            </button>
          })}
        </div>
        <p className="hint army-desktop-hint">Seules les pièces engagées peuvent être perdues.</p>
      </div>
      {collection.length > 0 && <section className="army-collection">
          <Section title="Collection"><span className="muted">{collection.length} {collection.length > 1 ? 'pièces' : 'pièce'}</span></Section>
          <div className="list">{collection.map(piece => <button className="row" key={piece.id} onClick={() => select(piece.type)}>
            <PieceArt type={piece.type} variant={piece.variant} size="m" />
            <div className="grow"><div className="t">{NAMES[piece.type]}</div><div className="s"><span className={'rar ' + piece.variant}>{VARIANTS[piece.variant].name}</span>{pieceLabels.has(piece.id) && ' · ' + pieceLabels.get(piece.id)}</div></div>
            <Price>{cost(piece.type, piece.variant)}</Price>
          </button>)}</div>
      </section>}
    </div>
    {editingKing && <KingPicker close={() => editKing(false)} />}
    {type && <FullScreen title={instances.length > 1 ? PLURAL[type] : NAMES[type]} close={() => select(null)}>
      <p className="detail-meta">{instances.length} en réserve · {LIMIT[type]} déployable{LIMIT[type] > 1 ? 's' : ''} par partie</p>
      {instances.length ? instances.map(piece => <div className="inst" key={piece.id}>
        <PieceArt type={piece.type} variant={piece.variant} size="m" />
        <div className="grow"><div className="t">{VARIANTS[piece.variant].name}</div><div className="s">{[pieceLabels.get(piece.id), piece.origin, cost(piece.type, piece.variant)].filter(Boolean).join(' · ')}</div></div>
        <span className="chip">Réserve</span>
      </div>) : <p className="empty">Aucun exemplaire.</p>}
      <div className="acts"><button className="btn line block" onClick={() => go('shop', 'atelier')}>Aller à la boutique</button></div>
    </FullScreen>}
  </>
}
