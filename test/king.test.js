import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { createServer } from 'vite'

const vite = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, ws: false, watch: null } })
after(() => vite.close())
const { cost, CONFIG, isCollection, kingPrizes, MIN_KING_PRICE, VARIANTS } = await vite.ssrLoadModule('/src/game/config.ts')
const { merchant, newPiece, reserve, equippedKing, kingFinishes } = await vite.ssrLoadModule('/src/game/economy.ts')
const { availableNpcOffer, freshMarket, validAskingPrice } = await vite.ssrLoadModule('/src/game/marketplace.ts')
const { beginMatch, playMove, settleMatch } = await vite.ssrLoadModule('/src/game/match.ts')
const { default: engine } = await vite.ssrLoadModule('/src/chess/engine.js')

test('la prime suit chaque exemplaire puis la nulle ou la défaite règle sa série', () => {
  const save = { coins: 0, nextId: 1, elo: 800, eloPeak: 800, pieces: [], lineup: {}, history: [],
    boardCollection: { equipped: 'paper' }, boardTiles: { equipped: {} },
    stats: { games: 0, wins: 0, draws: 0, losses: 0, earned: 0, captures: 0, lost: 0, promos: 0 } }
  const first = newPiece(save, 'k', 'marchand', 'argent', 0)
  const other = newPiece(save, 'k', 'marketplace', 'diamant', 0)
  assert.throws(() => newPiece(save, 'k', 'achat', 'plastique', 0))
  assert.equal(reserve(save).length, 0)

  function finish(result, why = 'Échec et mat') {
    const game = beginMatch(save, `match-${save.stats.games}`, 0, () => .9)
    const balance = save.coins
    save.game = game
    const receipt = settleMatch(save, game, result, why, 1)
    assert.equal(save.coins - balance, receipt.total)
    return receipt
  }

  save.kingFinishId = first.id
  for (const [index, expected] of [9, 13, 18, 23, 28, 28].entries()) {
    const receipt = finish('win')
    assert.equal(receipt.kingFinish.streak, index + 1)
    assert.equal(receipt.kingFinish.bonus, expected)
    assert.equal(receipt.total, receipt.winGain + expected)
    assert.equal(equippedKing(save)?.kingStreak, index + 1)
  }
  save.kingFinishId = other.id
  assert.equal(finish('win').kingFinish.bonus, 13)
  save.kingFinishId = first.id
  assert.equal(finish('draw', 'Pat').kingFinish.streak, 0)
  assert.equal(equippedKing(save)?.id, first.id)
  assert.equal(finish('win').kingFinish.bonus, 9)
  const loss = finish('loss', 'Abandon')
  assert.equal(loss.kingFinish.lostValue, 600)
  assert.equal(loss.net, loss.total - 600)
  assert.equal(equippedKing(save), undefined)
  assert.deepEqual(save.pieces.map(piece => [piece.id, piece.kingStreak]), [[other.id, 1]])
})

test('une victoire ajoute la finition portée par le roi adverse à la réserve', () => {
  const save = { coins: 0, nextId: 1, elo: 800, eloPeak: 800, pieces: [], lineup: {}, history: [],
    boardCollection: { equipped: 'paper' }, boardTiles: { equipped: {} },
    stats: { games: 0, wins: 0, draws: 0, losses: 0, earned: 0, captures: 0, lost: 0, promos: 0 } }
  const ownKing = newPiece(save, 'k', 'marchand', 'argent', 0)
  save.kingFinishId = ownKing.id
  const game = beginMatch(save, 'win', 0, () => .1)
  game.intro = false
  game.pos = engine.fromFEN('7k/8/5K2/6Q1/8/8/8/8 b - - 0 1')
  game.fv = Array(128).fill(null)
  game.fv[game.pos.kings.b] = 'diamant-poli'
  const move = (from, to, now) => playMove(save, game, { from: engine.parseSq(from), to: engine.parseSq(to) }, now)
  move('h8', 'h7', 1)
  const { end } = move('g5', 'g7', 2)
  assert.deepEqual(end, ['win', 'Échec et mat'])
  const receipt = settleMatch(save, game, ...end, 2)
  assert.equal(receipt.wonKingFinish, 'diamant-poli')
  assert.deepEqual(kingFinishes(save).map(piece => [piece.variant, piece.origin]), [['argent', 'marchand'], ['diamant-poli', 'victoire']])
  assert.equal(equippedKing(save)?.id, ownKing.id)
  assert.equal(save.stats.promos, 0)

  for (const result of ['draw', 'loss']) {
    const next = beginMatch(save, result, 3, () => .9)
    next.fv[next.pos.kings.w] = 'or'
    const summary = settleMatch(save, next, result, result === 'draw' ? 'Pat' : 'Abandon', 4)
    assert.equal(summary.wonKingFinish, undefined)
    assert.equal(kingFinishes(save).filter(piece => piece.origin === 'victoire').length, 1)
  }
})

test('le roi dispose de chaque finition de collection avec son prix et sa prime propres', () => {
  const variants = Object.keys(VARIANTS).filter(isCollection)
  assert.equal(variants.length, 10)
  const rates = {
    noyer: [250, 3, 5, 7, 9, 12], marquete: [290, 4, 6, 8, 11, 14], rouille: [340, 5, 7, 10, 13, 16],
    verre: [390, 6, 9, 12, 15, 19], patine: [450, 7, 10, 14, 18, 22], irise: [520, 8, 12, 16, 21, 25],
    argent: [600, 9, 13, 18, 23, 28], or: [720, 11, 16, 22, 28, 34], diamant: [900, 13, 19, 26, 33, 40],
    'diamant-poli': [1100, 15, 22, 30, 38, 46],
  }
  for (const variant of variants) {
    assert.deepEqual([cost('k', variant), ...kingPrizes(variant)], rates[variant])
  }
  assert.equal(cost('k', 'plastique'), 0)
  assert.equal(validAskingPrice(249, 'k'), false)
  assert.equal(validAskingPrice(250, 'k'), true)
  assert.equal(validAskingPrice(249, 'q'), true)
})

test('les boutiques proposent rarement des finitions de roi et tirent parmi les matériaux de collection', () => {
  const profile = { seed: 3721, merchantBought: { visit: null, idx: [] }, market: freshMarket() }
  let visits = 0
  let listings = 0
  const variants = new Set()
  for (let index = 0; index < 10_000; index++) {
    const visit = merchant(profile, index * CONFIG.merchantPeriod)
    assert.equal(visit.offers.length, 4)
    assert.equal(visit.left, 4)
    const royals = visit.offers.filter(offer => offer.type === 'k')
    assert.ok(royals.length <= 1)
    for (const offer of royals) {
      visits++
      assert.ok(isCollection(offer.variant))
      variants.add(offer.variant)
      assert.equal(offer.price, cost('k', offer.variant))
      assert.equal(offer.index, 4)
      const bought = merchant({ ...profile, merchantBought: { visit: index, idx: [3, offer.index] } }, index * CONFIG.merchantPeriod)
      assert.equal(bought.left, 3)
    }
    const listing = availableNpcOffer(profile, index, index * 25 * 60_000)
    if (listing?.type === 'k') {
      listings++
      assert.ok(isCollection(listing.variant))
      assert.ok(listing.price >= Math.max(MIN_KING_PRICE, Math.ceil(.85 * cost('k', listing.variant))))
      assert.ok(listing.price <= Math.ceil(1.2 * cost('k', listing.variant)))
    }
  }
  assert.ok(visits > 375 && visits < 625)
  assert.ok(listings > 10 && listings < 55)
  assert.deepEqual([...variants].sort(), Object.keys(VARIANTS).filter(isCollection).sort())
})
