import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'
import {
  applyTileCapture, availableTileCounts, emptyTileCollection, equipTile, matchTiles, rollBotTiles, TILE_CATALOG, tileTone,
} from '../src/game/boardTiles.ts'

const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, ws: false, watch: null } })
after(() => vite.close())
const { beginMatch, playMove, readyMatch, settleMatch } = await vite.ssrLoadModule('/src/game/match.ts')
const { previewAbandonment } = await vite.ssrLoadModule('/src/game/abandonment.ts')

test('le catalogue applique les tarifs et pourcentages aux deux teintes', () => {
  assert.equal(Object.keys(TILE_CATALOG).length, 36)
  for (const light of Object.values(TILE_CATALOG).filter(tile => tile.tone === 'light')) {
    const dark = TILE_CATALOG[`${light.material}-${light.finish}-dark`]
    assert.deepEqual([dark.price, dark.bonus, dark.penalty], [light.price, light.bonus, light.penalty])
  }
  const marble = TILE_CATALOG['marble-polished-light']
  assert.deepEqual([marble.price, marble.bonus, marble.penalty], [6_000, 900, 900])
  const diamond = TILE_CATALOG['diamond-ornate-dark']
  assert.deepEqual([diamond.price, diamond.bonus, diamond.penalty], [32_000, 6_400, 9_600])
})

test('le placement réserve un exemplaire et impose la moitié et la teinte', () => {
  const collection = emptyTileCollection()
  const id = 'wood-classic-dark'
  collection.owned[id] = 1
  assert.equal(Array.from({ length: 32 }, (_, slot) => tileTone(slot)).filter(tone => tone === 'dark').length, 16)
  assert.equal(equipTile(collection, -1, id), false)
  assert.equal(equipTile(collection, 32, id), false)
  assert.equal(equipTile(collection, 1, id), false)
  assert.equal(equipTile(collection, 0, id), true)
  assert.equal(equipTile(collection, 2, id), false)
  assert.equal(availableTileCounts(collection)[id], 0)
  assert.deepEqual(matchTiles(collection, 'w').board, { 0: id })
  assert.deepEqual(matchTiles(collection, 'b').board, { 119: id })
  assert.equal(equipTile(collection, 0, null), true)
  assert.equal(availableTileCounts(collection)[id], 1)
  assert.equal(matchTiles(collection, 'w'), undefined)
})

test('la destruction vide la case et conserve les primes déjà acquises', () => {
  const collection = emptyTileCollection()
  const id = 'wood-classic-dark'
  collection.owned[id] = 2
  equipTile(collection, 0, id)
  equipTile(collection, 2, id)
  const tiles = matchTiles(collection, 'b')

  applyTileCapture(collection, tiles, 'b', 119, true)
  applyTileCapture(collection, tiles, 'b', 119, true)
  applyTileCapture(collection, tiles, 'b', 119, false)
  applyTileCapture(collection, tiles, 'b', 119, false)

  assert.deepEqual(tiles, { board: { 117: id }, bonuses: 200, penalties: 50, destroyed: 1, lostValue: 1_000 })
  assert.deepEqual(collection, { owned: { [id]: 1 }, equipped: { 2: id } })
  assert.deepEqual(matchTiles(collection, 'w').board, { 2: id })
})

test('la capture sur la dalle adverse rapporte au joueur le montant exact du malus de la dalle', () => {
  const tile = TILE_CATALOG['wood-classic-light']
  const d5 = 4 * 16 + 3

  for (const playerCaptures of [true, false]) {
    const save = {
      coins: 1_000, elo: 400, eloPeak: 400, history: [],
      pieces: [{ id: 1, type: 'p', variant: 'bois', status: 'reserve' }],
      lineup: { [playerCaptures ? 'e2' : 'd2']: 1 },
      boardCollection: { equipped: 'paper' }, boardTiles: emptyTileCollection(), timers: { owned: [] },
      stats: { games: 0, wins: 0, losses: 0, draws: 0, earned: 0, captures: 0, lost: 0, promos: 0 },
    }
    if (!playerCaptures) {
      save.boardTiles.owned[tile.id] = 1
      assert.equal(equipTile(save.boardTiles, 28, tile.id), true)
    }

    const game = beginMatch(save, 'tile-capture', 0, () => playerCaptures ? .45 : .75)
    if (playerCaptures) game.botTiles = { [d5]: tile.id }
    readyMatch(game, 0)
    assert.ok(playMove(save, game, { from: 20, to: 52 }, 1)) // e2–e4
    assert.ok(playMove(save, game, { from: 99, to: d5 }, 2)) // d7–d5
    assert.equal(game.tiles?.bonuses ?? 0, 0)
    assert.equal(playMove(save, game, { from: 52, to: d5 }, 3).capture, true) // e4×d5

    assert.equal((playerCaptures ? game.botTiles : game.tiles.board)[d5], undefined)
    const { save: resigningSave, game: resigningGame } = structuredClone({ save, game })
    resigningGame.tiles.bonuses += tile.bonus // Prime personnelle, cumulée avec la prime adverse éventuelle.
    if (!playerCaptures) resigningGame.captures.push({ t: 'p', v: 'bois' })
    resigningGame.plastic = 1
    const preview = previewAbandonment(resigningSave, resigningGame)
    const abandoned = settleMatch(resigningSave, resigningGame, 'loss', 'Abandon', 4)
    assert.deepEqual(abandoned.tiles, {
      bonuses: 0, penalties: game.tiles.penalties, destroyed: game.tiles.destroyed, lostValue: game.tiles.lostValue,
    })
    assert.ok(abandoned.capGain > 0)
    assert.ok(abandoned.malusLoss > 0)
    assert.equal(abandoned.collGain, 0)
    assert.equal(abandoned.total, abandoned.capGain - abandoned.malusLoss - game.bot.reward - abandoned.tiles.penalties)
    assert.equal(abandoned.total, preview.total)
    assert.equal(resigningSave.coins, preview.balance)
    assert.deepEqual(resigningSave.boardTiles, save.boardTiles)

    const receipt = settleMatch(save, game, 'draw', 'Pat', 4)
    assert.equal(receipt.tiles.bonuses, playerCaptures ? tile.penalty : 0)
    assert.equal(receipt.tiles.penalties, playerCaptures ? 0 : tile.penalty)
    assert.equal(save.coins, 1_000 + receipt.capGain + (playerCaptures ? tile.penalty : -tile.penalty))
  }
})

test('l’Automate tire les dalles à 20 % par partie, puis 5 % par case de son camp', () => {
  const draws = [0.20]
  assert.equal(rollBotTiles('w', () => draws.shift()), undefined)
  assert.equal(draws.length, 0)

  const none = [0.19, ...Array(32).fill(0.05)]
  assert.equal(rollBotTiles('w', () => none.shift()), undefined)
  assert.equal(none.length, 0)

  for (const color of ['w', 'b']) {
    const all = [0.19, ...Array.from({ length: 32 }, () => [0.049, 0]).flat()]
    const board = rollBotTiles(color, () => all.shift())
    assert.equal(Object.keys(board).length, 32)
    assert.equal(all.length, 0)
    for (const [square, id] of Object.entries(board)) {
      const rank = Number(square) >> 4
      const file = Number(square) & 7
      assert.equal(rank < 4, color === 'w')
      assert.equal(TILE_CATALOG[id].tone, tileTone(rank * 8 + file))
    }
  }
})

test('le tirage du modèle donne la même chance aux 18 références de la teinte', () => {
  for (const [slot, tone] of [[0, 'dark'], [1, 'light']]) {
    const models = Object.values(TILE_CATALOG).filter(tile => tile.tone === tone)
    const drawn = models.map((_, index) => {
      const draws = [0, ...Array(slot).fill(0.05), 0, (index + 0.5) / models.length]
      return rollBotTiles('w', () => draws.shift() ?? 0.05)[slot]
    })
    assert.equal(models.length, 18)
    assert.deepEqual(drawn, models.map(tile => tile.id))
  }
})
