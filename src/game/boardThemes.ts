export const BOARD_THEMES = {
  paper: { name: 'Encre & Papier', description: 'Papier ivoire et hachures d’origine.', price: 0 },
  vellum: { name: 'Vélin sépia', description: 'Papier chaud et gravure diagonale.', price: 90 },
  slate: { name: 'Gravure d’ardoise', description: 'Papier gris bleuté et trame verticale.', price: 160 },
  copper: { name: 'Cuivre gravé', description: 'Papier cuivré et fines hachures croisées.', price: 260 },
} as const

export type BoardTheme = keyof typeof BOARD_THEMES
export const DEFAULT_BOARD_THEME: BoardTheme = 'paper'
const BOT_BOARD_THEME_CHANCE = .30
const premiumThemes = (Object.keys(BOARD_THEMES) as BoardTheme[]).filter(theme => BOARD_THEMES[theme].price > 0)

export function rollBotBoardTheme(random: () => number): BoardTheme | undefined {
  if (!premiumThemes.length || random() >= BOT_BOARD_THEME_CHANCE) return undefined
  return premiumThemes[Math.floor(random() * premiumThemes.length)]
}

export interface BoardCollection {
  owned: BoardTheme[]
  equipped: BoardTheme
}

export function startingBoardCollection(): BoardCollection {
  return { owned: [DEFAULT_BOARD_THEME], equipped: DEFAULT_BOARD_THEME }
}
