import engine, { type Position } from '../chess/engine'
import { CONFIG, cost, matchBot, VARIANTS, type Variant } from '../game/config'
import type { Game, History, Loss, Marker, Piece, Save, Settings, Summary } from '../game/model'
import { emptyClocks } from '../game/timers'

const legacySaveKey = 'chessproject.save.v1'

export function discardLegacySave() {
  try {
    localStorage.removeItem(legacySaveKey)
  } catch {
    // IndexedDB has already stored the new save if localStorage is unavailable.
  }
}

function readLegacy<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null
  } catch {
    return null
  }
}

const variant = (value?: Variant): Variant => value && Object.hasOwn(VARIANTS, value) ? value : 'bois'
const normalizeMarker = (value: Marker | Marker['t']): Marker =>
  typeof value === 'string' ? { t: value, v: 'bois' } : { ...value, v: variant(value.v) }

type OldSummary = Omit<Summary, 'id' | 'notation' | 'lost' | 'coll'> & {
  lost: Loss[]
  lostPromo?: Loss[]
  coll: number
}
type OldGame = Omit<Game, 'id' | 'lost' | 'consumed' | 'transformedValue' | 'last' | 'clocks'> & {
  lostIds?: number[]
  lostPromos?: { promo: Piece['type']; variant: Variant }[]
  consumed?: number[]
  last: { from: number; to: number } | null
}
type OldSave = Omit<Save, 'game' | 'lastSummary'> & { v: number; game: OldGame | null; lastSummary: OldSummary | null }

export function linkLegacyReceipt(history: History[], receipt: Summary) {
  const entry = history.find(item => item.id === receipt.id ||
    (!item.id && item.date === receipt.date && item.result === receipt.result && item.bot === receipt.bot))
  if (entry) entry.id = receipt.id
  return !!entry
}

function normalizeRepetitions(reps: Record<string, number>) {
  const keys: Record<string, number> = {}
  for (const [key, count] of Object.entries(reps)) {
    const b = Array.from(key.slice(0, 128), letter => letter === '.' ? null : letter)
    const pos: Position = {
      b, turn: key[128] === 'w' ? 'w' : 'b',
      castle: { K: key[129] === '1', Q: key[130] === '1', k: key[131] === '1', q: key[132] === '1' },
      ep: Number(key.slice(133)), half: 0, full: 1, kings: { w: b.indexOf('K'), b: b.indexOf('k') },
    }
    const canonical = engine.key(pos)
    keys[canonical] = (keys[canonical] ?? 0) + count
  }
  return keys
}

export function migrateSave(fresh: Save): Save {
  const old = readLegacy<OldSave>(legacySaveKey)
  if (old?.v !== 1 || !Array.isArray(old.pieces) || !old.stats) return fresh
  const pieces = old.pieces
    .filter(piece => piece.status === 'reserve' || piece.status === 'engaged')
    .map(piece => ({ ...piece, variant: variant(piece.variant) }))
  const byId = new Map(pieces.map(piece => [piece.id, piece]))
  const legacy = old.game
  let game: Game | null = null
  if (legacy) {
    const { lostIds = [], lostPromos = [], consumed = [], ...data } = legacy
    const lost = lostIds.flatMap(id => {
      const piece = byId.get(id)
      return piece ? [{ t: piece.type, v: piece.variant, w: cost(piece.type, piece.variant) }] : []
    }).concat(lostPromos.map(piece => ({ t: piece.promo, v: variant(piece.variant), w: 0 })))
    const transformedValue = consumed.reduce((sum, id) => {
      const piece = byId.get(id)
      return sum + (piece ? cost(piece.type, piece.variant) : 0)
    }, 0)
    for (const id of [...lostIds, ...consumed]) byId.delete(id)
    const bot = data.bot ?? matchBot(old.elo ?? fresh.elo)
    game = {
      ...data, me: data.me ?? 'w', id: 'legacy-' + legacy.startedAt,
      clocks: emptyClocks(),
      bot: { ...bot, elo: Math.max(CONFIG.eloFloor, bot.elo) },
      last: data.last && { ...data.last, flag: '' },
      fv: data.fv ?? Array(128).fill(null),
      captures: (data.captures ?? []).map(normalizeMarker),
      reps: normalizeRepetitions(data.reps ?? {}),
      lost, consumed: consumed.length, transformedValue, plastic: data.plastic ?? 0, coll: Math.round((data.coll ?? 0) * 100),
    }
  }
  const summary = old.lastSummary
  const { coins, lineup, lastDaily, lastWeekly, stats, elo, eloPeak, seed, merchantBought } = old
  const rating = Math.max(CONFIG.eloFloor, elo ?? fresh.elo)
  const history = (old.history ?? []).slice(0, CONFIG.historyLimit)
  const lastSummary: Summary | null = summary && {
    ...summary, id: 'legacy-summary-' + summary.date, notation: [], coll: Math.round((summary.coll ?? 0) * 100),
    lost: [...(summary.lost ?? []), ...(summary.lostPromo ?? [])], captures: summary.captures.map(normalizeMarker),
  }
  return {
    ...fresh, coins, lineup, lastDaily, lastWeekly, stats: { ...fresh.stats, ...stats },
    history, elo: rating, eloPeak: Math.max(rating, eloPeak ?? fresh.eloPeak),
    seed: seed ?? fresh.seed, merchantBought: merchantBought ?? fresh.merchantBought, game,
    nextId: Math.max(fresh.nextId, old.nextId || 1, ...pieces.map(piece => piece.id + 1)),
    pieces: [...byId.values()].map(piece => game ? piece : { ...piece, status: 'reserve' }),
    lastSummary: lastSummary && linkLegacyReceipt(history, lastSummary) ? lastSummary : null,
  }
}

export function migrateSettings(defaults: Settings): Settings {
  const previous = readLegacy<Partial<Settings>>('chessproject.settings')
  return { ...defaults, theme: previous?.theme ?? defaults.theme, sound: previous?.sound ?? defaults.sound }
}
