import { createContext, useContext, type ReactNode } from 'react'
import type { Save, Settings } from '../game/model'
import type { Command, Feedback } from '../storage/database'
import { Icon, Price, balance } from './primitives'

export type Screen = 'home' | 'play' | 'prep' | 'army' | 'shop' | 'profile' | 'summary' | 'clandestine' | 'clandestineArmy'
export type ShopTab = 'atelier' | 'marchand' | 'revente' | 'marketplace' | 'annonces' | 'echiquiers' | 'dalles' | 'chronometres'

export interface AppContext {
  save: Save
  settings: Settings
  coinBalance: number
  now: number
  busy: boolean
  error: string
  clearError: () => void
  screen: Screen
  shop: ShopTab
  merchantHasNews: boolean
  pieceLabels: ReadonlyMap<number, string>
  go: (screen: Screen, shop?: ShopTab) => void
  run: (command: Command) => Promise<Feedback>
  setSettings: (settings: Partial<Settings>) => void
  showReceipt: (id?: string) => void
  openClandestine: (id: string) => void
}

export const AppContext = createContext<AppContext | null>(null)

export function useApp() {
  const app = useContext(AppContext)
  if (!app) throw new Error('AppContext is missing')
  return app
}

export function Header({ children, back }: { children: ReactNode; back?: Screen | (() => void) }) {
  const { coinBalance, go } = useApp()
  return <header className="top">
    {back && <button className="icon-btn -ml-3" type="button" onClick={() => typeof back === 'function' ? back() : go(back)} aria-label="Retour"><Icon name="back" /></button>}
    <div className="min-w-0 flex-1">{children}</div>
    <button className={`bal num ${coinBalance < 0 ? 'neg' : ''}`} type="button" onClick={() => go('shop')}
      aria-label={'Solde ' + balance(coinBalance) + ' jetons'}>
      <Price>{balance(coinBalance)}</Price>
    </button>
  </header>
}
