import type { PieceType } from '../chess/engine'
import { BACK_RANK, cost, eloAfter, matchBot } from '../game/config'
import { dailyRewardDay } from '../game/dailyReward'
import { deployable, equippedKing, inventoryValue, reserve } from '../game/economy'
import { Header, useApp } from '../ui/context'
import { HistoryRow, Icon, PieceArt, Price, Section } from '../ui/primitives'
import { Clandestine } from './Clandestine'

export function Home() {
  const { save, coinBalance, go, run, now, busy, showReceipt } = useApp()
  const bot = matchBot(save.elo)
  const win = eloAfter(save.elo, bot, 'win', save.stats.games) - save.elo
  const date = new Date(now)
  const hour = date.getHours()
  const greeting = hour < 6 ? 'Bonne nuit' : hour < 18 ? 'Bonjour' : 'Bonsoir'
  const bonus = save.dailyReward?.day === dailyRewardDay(now) ? save.dailyReward : undefined
  const available = reserve(save).sort((a, b) => cost(b.type, b.variant) - cost(a.type, a.variant))
  const king = equippedKing(save)
  const last = save.history[0]
  const seen: Partial<Record<PieceType, number>> = {}
  const rank = (types: string) => [...types].map((letter, index) => {
    const type = letter as PieceType
    if (type === 'k') return <PieceArt key={index} type={type} variant={king?.variant} />
    const offset = seen[type] ?? 0
    seen[type] = offset + 1
    const piece = available.filter(item => item.type === type)[offset]
    return <PieceArt key={index} type={type} variant={piece?.variant} ghost={!piece} />
  })
  return <>
    <Header>
      <div className="kicker">{date.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</div>
      <div className="wordmark mt-1">{greeting}.</div>
    </Header>
    <div className="desktop-split home-layout">
      <div className="home-left">
        <div className="home-main">
          <section className="hero">
            <svg className="art pc" viewBox="0 0 1 1" aria-hidden="true"><use href="#wk" width="1" height="1" /></svg>
            <div className="kicker">Ton Elo</div>
            <div className="name num">{save.elo}</div>
            <div className="meta"><span>contre {bot.name} {bot.elo}</span><i className="sep" /><span>victoire +{bot.reward} · +{win} Elo</span></div>
            <div className="acts">
              <button className="btn paper" onClick={() => go('prep')}>Jouer</button>
              <button className="btn ghost" onClick={() => go('play')}>Détails</button>
            </div>
          </section>
          {bonus && !bonus.claimed && <div className="list mt-3"><div className="claim">
            <div className="gift"><Icon name="gift" /></div>
            <div className="flex-1">
              <div className="font-semibold">Bonus du jour</div>
              <div className="muted text-[13px]">Série · {bonus.streak} {bonus.streak === 1 ? 'jour' : 'jours'}</div>
            </div>
            <button className="btn ink sm" disabled={busy} onClick={() => void run({ name: 'claim', day: bonus.day })} aria-label={'Récupérer ' + bonus.amount + ' jetons'}><Price>+{bonus.amount}</Price></button>
          </div></div>}
          {!available.length && coinBalance < 2 && <p className="hint">Ton armée est vide. Les bonus de connexion te permettront de la reconstruire.</p>}
          {coinBalance < 0 && <p className="hint neg">Ton solde est négatif. Récupère tes bonus, gagne des parties ou revends des pièces pour le renflouer.</p>}
        </div>
        <div className="home-army">
          <Section title="Ton armée"><button onClick={() => go('army')}>Gérer</button></Section>
          <button className="card armystrip tap w-full text-left" onClick={() => go('army')}>
            <div className="rank">{rank('pppppppp')}</div><div className="rank mt-0.5">{rank(BACK_RANK)}</div>
            <div className="foot"><span><b className="num">{deployable(save)}</b> / 15 déployables</span><Price>{inventoryValue(available)} en réserve</Price></div>
          </button>
        </div>
      </div>
      <div className="home-activity">
        <Clandestine />
        {last && <><Section title="Dernière partie"><button onClick={() => go('profile')}>Historique</button></Section>
          <div className="list"><HistoryRow entry={last} onOpen={() => showReceipt(last.id)} /></div></>}
      </div>
    </div>
  </>
}
