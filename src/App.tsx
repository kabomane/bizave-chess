import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { PieceDefinitions } from './assets/sprite'
import { merchant } from './game/economy'
import { marketHasUpdates } from './game/marketplace'
import type { Game, Settings } from './game/model'
import { Army } from './screens/Army'
import { ClandestinePage, PREPARE_ACTIVE } from './screens/Clandestine'
import { GameView, Intro } from './screens/GameView'
import { Home } from './screens/Home'
import { Play, Prep } from './screens/Play'
import { Profile } from './screens/Profile'
import { Shop } from './screens/Shop'
import { Summary } from './screens/Summary'
import { changeSettings, commit, initialize, markMerchantSeen, readReceipt, readSave, readSettings,
  synchronizeClandestine, synchronizeDailyReward, unlimitedTokens, type Command, type Feedback } from './storage/database'
import { AppContext, type Screen, type ShopTab } from './ui/context'
import { playSound } from './ui/feedback'
import { inventoryLabels } from './ui/inventoryLabels'
import { ActionError, Icon } from './ui/primitives'

const navigation = [['home', 'Accueil'], ['play', 'Jouer'], ['army', 'Armée'], ['shop', 'Boutique'], ['profile', 'Profil']] as const

export function App() {
  const [ready, setReady] = useState(false)
  const [initialError, setInitialError] = useState(false)
  const [screen, setScreen] = useState<Screen>('home')
  const [shop, setShop] = useState<ShopTab>('atelier')
  const [returnScreen, setReturnScreen] = useState<Screen>('home')
  const [receiptId, setReceiptId] = useState<string>()
  const [clandestineId, setClandestineId] = useState<string>()
  const [finalPosition, setFinalPosition] = useState<Game>()
  const [now, setNow] = useState(Date.now)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const pending = useRef(false)
  const lastActive = useRef<string | undefined>(undefined)
  const revealTimer = useRef<number | undefined>(undefined)
  const settingsRef = useRef<Settings | undefined>(undefined)
  const save = useLiveQuery(() => ready ? readSave() : undefined, [ready])
  const pieceLabels = useMemo(() => inventoryLabels(save?.pieces ?? []), [save?.pieces])
  const settings = useLiveQuery(() => ready ? readSettings() : undefined, [ready])
  const storedReceipt = useLiveQuery(() => receiptId ? readReceipt(receiptId) : undefined, [receiptId])
  const game = finalPosition ?? save?.game
  const activeMatchId = game?.id ?? save?.clandestineEntry
  const receipt = receiptId && storedReceipt?.id === receiptId ? storedReceipt :
    (!receiptId || save?.lastSummary?.id === receiptId) ? save?.lastSummary : undefined

  useEffect(() => {
    let mounted = true
    void initialize().then(receipt => {
      if (!mounted) return
      if (receipt) {
        setReceiptId(receipt.id)
        setScreen('summary')
      }
      setReady(true)
    }, () => { if (mounted) setInitialError(true) })
    function tick() {
      const time = Date.now()
      setNow(time)
      if (document.visibilityState === 'visible') void synchronizeDailyReward(time).catch(error => console.error(error))
    }
    const timer = window.setInterval(tick, 1000 * 15)
    document.addEventListener('visibilitychange', tick)
    return () => {
      mounted = false
      window.clearInterval(timer)
      window.clearTimeout(revealTimer.current)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [])

  useEffect(() => {
    if (!ready) return
    function sync() { void synchronizeClandestine().catch(error => console.error(error)) }
    function restore(event: PageTransitionEvent) { if (event.persisted) sync() }
    sync()
    const timer = window.setInterval(sync, 1000)
    document.addEventListener('visibilitychange', sync)
    window.addEventListener('pageshow', restore)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', sync)
      window.removeEventListener('pageshow', restore)
    }
  }, [ready])

  useEffect(() => {
    settingsRef.current = settings
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    function apply() {
      document.documentElement.dataset.theme = !settings || settings.theme === 'system' ? media.matches ? 'dark' : 'light' : settings.theme
    }
    apply()
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [settings])

  const view = game ? game.intro ? 'intro' : 'game' : screen === 'clandestineArmy' ? 'prep' : screen
  useEffect(() => {
    document.body.classList.toggle('ingame', view === 'intro' || view === 'game')
    document.body.classList.toggle('full', ['intro', 'game', 'prep', 'summary', 'clandestine'].includes(view))
    document.body.classList.toggle('shop-view', view === 'shop')
    window.scrollTo(0, 0)
  }, [view])

  useEffect(() => {
    if (activeMatchId) {
      lastActive.current = activeMatchId
    } else if (save?.lastSummary && save.lastSummary.id === lastActive.current) {
      lastActive.current = undefined
      setReceiptId(undefined)
      setReturnScreen('home')
      setScreen('summary')
    }
  }, [activeMatchId, save?.lastSummary])

  const merchantStock = save && merchant(save, now)
  const merchantOpen = view === 'shop' && shop === 'marchand'
  const unreadVisit = merchantStock && merchantStock.left > 0 && merchantStock.visit !== save?.merchantSeenVisit
    ? merchantStock.visit : undefined

  useEffect(() => {
    if (!merchantStock) return
    const timer = window.setTimeout(() => setNow(Date.now()), Math.max(0, now + merchantStock.remaining - Date.now()))
    return () => window.clearTimeout(timer)
  }, [now, merchantStock?.remaining])

  useEffect(() => {
    if (merchantOpen && unreadVisit !== undefined) {
      void markMerchantSeen(unreadVisit).catch(error => console.error(error))
    }
  }, [merchantOpen, unreadVisit])

  const clearError = useCallback(() => setError(''), [])

  const go = useCallback((destination: Screen, tab?: ShopTab) => {
    if (tab) setShop(tab)
    setScreen(destination)
    setReceiptId(undefined)
    setError('')
    if (settingsRef.current?.sound) playSound('tap')
    window.scrollTo(0, 0)
  }, [])

  const run = useCallback(async (command: Command): Promise<Feedback> => {
    const automatic = command.name === 'syncMarket' || command.name === 'clandestineWatch' || command.name === 'clandestineActiveCheckIn' ||
      command.name === 'timeout' || command.name === 'activeBotPlan' ||
      (command.name === 'move' && command.by === 'bot')
    if (!automatic && pending.current) return { changed: false }
    if (!automatic) {
      pending.current = true
      setBusy(true)
      setError('')
    }
    try {
      const result = await commit(command)
      if (command.name === 'marketBuy' || command.name === 'offer') setNow(Date.now())
      if (!result.changed && result.message && !automatic) setError(result.message)
      if (result.audio && settingsRef.current?.sound) playSound(result.audio)
      if (command.name === 'resetSave' && result.changed) go('home')
      if (result.summary) {
        lastActive.current = undefined
        setReceiptId(result.summary.id)
        setReturnScreen('home')
        setScreen('summary')
        if (result.finalPosition && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
          setFinalPosition(result.finalPosition)
          revealTimer.current = window.setTimeout(() => {
            lastActive.current = undefined
            setFinalPosition(undefined)
          }, 700)
        }
      }
      return result
    } catch (error) {
      console.error(error)
      const message = 'Sauvegarde impossible. Réessaie.'
      if (!automatic || command.name === 'move') setError(message)
      return { changed: false, message }
    } finally {
      if (!automatic) {
        pending.current = false
        setBusy(false)
      }
    }
  }, [go])

  const market = save?.market
  useEffect(() => {
    if (market && marketHasUpdates(market, now)) void run({ name: 'syncMarket' })
  }, [market, now, run])

  function showReceipt(id?: string) {
    setError('')
    setReceiptId(id)
    setReturnScreen(screen)
    setScreen('summary')
  }

  if (!save || !settings) return <main id="view">
    {initialError ? <><h1 className="title">Sauvegarde indisponible</h1>
      <p className="hint">Ce navigateur doit autoriser le stockage local pour jouer.</p>
      <button className="btn line mt-4" onClick={() => window.location.reload()}>Réessayer</button></> : <p className="empty" role="status">Ouverture de la sauvegarde…</p>}
  </main>

  const context = {
    save, settings, coinBalance: unlimitedTokens ? Infinity : save.coins, now, busy, error, clearError, screen, shop, go, run, showReceipt,
    openClandestine: (id: string) => { setClandestineId(id); go('clandestine') },
    pieceLabels, merchantHasNews: unreadVisit !== undefined && !merchantOpen,
    setSettings: (change: Partial<Settings>) => {
      setError('')
      void changeSettings(change).catch(() => setError('Impossible d’enregistrer le réglage.'))
    },
  }

  return <AppContext.Provider value={context}>
    <PieceDefinitions />
    <main id="view" className="enter" key={view} data-view={view}>
      {error && <ActionError className="page-error">{error}</ActionError>}
      {game ? (game.intro ? <Intro key={game.id} game={game} /> : <GameView key={game.id} game={game} ended={!!finalPosition} />) : <>
        {screen === 'home' && <Home />}
        {screen === 'play' && <Play />}
        {screen === 'prep' && <Prep />}
        {screen === 'clandestineArmy' && <Prep clandestineBack={() => context.openClandestine(PREPARE_ACTIVE)} />}
        {screen === 'army' && <Army />}
        {screen === 'shop' && <Shop />}
        {screen === 'profile' && <Profile />}
        {screen === 'clandestine' && clandestineId && <ClandestinePage id={clandestineId} />}
        {screen === 'summary' && (receipt ? <Summary receipt={receipt} back={() => go(returnScreen)} /> :
          <button className="btn line" onClick={() => go('play')}>Retour</button>)}
      </>}
    </main>
    {!game && screen !== 'prep' && screen !== 'clandestineArmy' && screen !== 'summary' && screen !== 'clandestine' && <nav aria-label="Navigation principale"><div className="in">
      {navigation.map(([key, label]) => <button key={key} className={key === screen ? 'on' : ''} aria-current={key === screen ? 'page' : undefined} onClick={() => go(key)}>
        <Icon name={key} /><span>{label}</span>{key === 'shop' && context.merchantHasNews && <i className="badge" />}
      </button>)}
    </div></nav>}
  </AppContext.Provider>
}
