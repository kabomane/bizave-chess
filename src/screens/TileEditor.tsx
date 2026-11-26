import { useState, type KeyboardEvent } from 'react'
import { availableTileCounts, TILE_CATALOG, tileTone, type TileId } from '../game/boardTiles'
import { FILES } from '../game/config'
import { tileLabel, tileSurface, TileSwatch } from '../ui/BoardTile'
import { useApp } from '../ui/context'
import { FullScreen } from '../ui/FullScreen'
import { formatCoins, Price } from '../ui/primitives'

const boardSlots = Array.from({ length: 32 }, (_, index) => (3 - Math.floor(index / 8)) * 8 + index % 8)
const slotName = (slot: number) => FILES[slot % 8] + (Math.floor(slot / 8) + 1)
const toneName = (slot: number) => tileTone(slot) === 'light' ? 'claire' : 'foncée'

export function TileEditor({ close }: { close: () => void }) {
  const { save, run, go, busy, clearError } = useApp()
  const [selected, select] = useState<number | null>(null)
  const collection = save.boardTiles
  const used = Object.keys(collection.equipped).length
  const counts = availableTileCounts(collection)
  const current = selected === null ? undefined : collection.equipped[selected]
  const options = (Object.keys(counts) as TileId[])
    .filter(id => selected !== null && TILE_CATALOG[id].tone === tileTone(selected) && ((counts[id] ?? 0) > 0 || id === current))
    .sort((a, b) => TILE_CATALOG[a].price - TILE_CATALOG[b].price)
  const theme = save.boardCollection.equipped

  function choose(slot: number) {
    clearError()
    select(slot)
  }

  function moveFocus(event: KeyboardEvent<HTMLButtonElement>, slot: number) {
    const arrows: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: -8, ArrowUp: 8 }
    const offset = arrows[event.key]
    if (offset === undefined) return
    event.preventDefault()
    const next = slot + offset
    if (next < 0 || next >= 32 || (Math.abs(offset) === 1 && Math.floor(next / 8) !== Math.floor(slot / 8))) return
    event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(`[data-tile-slot="${next}"]`)?.focus()
    choose(next)
  }

  return <FullScreen title="Placer les dalles" close={close} wide>
    <div className="tile-editor">
      <div>
        <p className="tile-editor-count num">{used} / 32 <span>dalles équipées</span></p>
        <div className="tile-editor-board" role="group" aria-label="Cases de ton demi-échiquier">
          {boardSlots.map(slot => {
            const id = collection.equipped[slot]
            return <button key={slot} data-tile-slot={slot} type="button" data-board-theme={theme} {...tileSurface(id)}
              className={'board-theme-square' + (tileTone(slot) === 'dark' ? ' d' : '')}
              aria-pressed={selected === slot} tabIndex={slot === (selected ?? 0) ? 0 : -1}
              aria-label={`${slotName(slot)} · case ${toneName(slot)}${id ? ' · ' + tileLabel(id) : ''}`}
              onClick={() => choose(slot)} onKeyDown={event => moveFocus(event, slot)}>
              {(slot < 8 || slot % 8 === 0) && <span aria-hidden="true">{slot < 8 ? FILES[slot] : Math.floor(slot / 8) + 1}</span>}
            </button>
          })}
        </div>
        <p className="action-note">Tes dalles gardent leur position de ton côté, même si tu joues les Noirs.</p>
      </div>
      <div className="tile-editor-options">
        {selected === null ? <p className="empty">Choisis une case pour placer ou retirer une dalle.</p> : <>
          <h3 className="h2">{slotName(selected)} · Case {toneName(selected)}</h3>
          {options.length ? <div className="list">{options.map(id => <button type="button" key={id} className="row tile-option"
            disabled={busy || current === id} onClick={() => void run({ name: 'equipTile', slot: selected, tile: id })}>
            <TileSwatch id={id} />
            <div className="grow"><div className="t">{tileLabel(id)}</div>
              <div className="s">{current === id ? 'Équipée ici' : `${counts[id]} en réserve`}</div>
            </div>
            <Price>+{formatCoins(TILE_CATALOG[id].bonus)}</Price>
          </button>)}</div> : <p className="empty">Aucune dalle {toneName(selected)} disponible.</p>}
          {current && <button type="button" className="btn line block" disabled={busy}
            onClick={() => void run({ name: 'equipTile', slot: selected, tile: null })}>Retirer la dalle</button>}
        </>}
        {Object.keys(collection.owned).length === 0 && <button type="button" className="btn line block" onClick={() => { close(); go('shop', 'dalles') }}>Voir les dalles en boutique</button>}
      </div>
    </div>
  </FullScreen>
}
