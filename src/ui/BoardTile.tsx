import { TILE_CATALOG, TILE_FINISHES, type TileId } from '../game/boardTiles'

export function tileSurface(id?: TileId) {
  if (!id) return
  const tile = TILE_CATALOG[id]
  return { 'data-tile-material': tile.material, 'data-tile-tone': tile.tone, 'data-tile-finish': tile.finish }
}

export function tileLabel(id: TileId) {
  const tile = TILE_CATALOG[id]
  return tile.name + ' · ' + TILE_FINISHES[tile.finish].name
}

export function TileSwatch({ id, className = '' }: { id: TileId; className?: string }) {
  return <span className={'tile-swatch ' + className} {...tileSurface(id)} aria-hidden="true" />
}
