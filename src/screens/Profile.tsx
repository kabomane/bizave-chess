import { isCollection } from '../game/config'
import { inventoryValue } from '../game/economy'
import type { Settings } from '../game/model'
import { Header, useApp } from '../ui/context'
import { formatCoins, HistoryRow, Price, Section } from '../ui/primitives'

const appearances: [Settings['theme'], string][] = [['system', 'Auto'], ['light', 'Clair'], ['dark', 'Sombre']]

export function Profile() {
  const { save, settings, setSettings, showReceipt, busy, run } = useApp()
  const stats = save.stats
  const collection = save.pieces.filter(piece => isCollection(piece.variant)).length
  const winRate = stats.games ? Math.round(stats.wins / stats.games * 100) : 0
  const results = [
    { outcome: 'win', count: stats.wins, label: stats.wins === 1 ? 'victoire' : 'victoires' },
    { outcome: 'loss', count: stats.losses, label: stats.losses === 1 ? 'défaite' : 'défaites' },
    { outcome: 'draw', count: stats.draws, label: stats.draws === 1 ? 'nulle' : 'nulles' },
  ]
  return <>
    <Header><h1 className="title">Profil</h1></Header>
    <div className="profile-stats">
      <section className="card profile-stat">
        <h2 className="kicker">Classement</h2>
        <div className="profile-value"><strong className="num">{save.elo}</strong> Elo</div>
        <p className="muted">Record <b className="num">{save.eloPeak}</b></p>
      </section>
      <section className="card profile-stat">
        <h2 className="kicker">Bilan des parties</h2>
        <div className="profile-value"><strong className="num">{winRate} %</strong> de victoires</div>
        <p className="muted"><b className="num">{formatCoins(stats.games)}</b> {stats.games === 1 ? 'partie jouée' : 'parties jouées'}</p>
        {stats.games > 0 && <div className="profile-results-bar" aria-hidden="true">{results.map(({ outcome, count }) =>
          <span key={outcome} className={outcome} style={{ flexGrow: count }} />)}</div>}
        <ul className="profile-results">{results.map(({ outcome, count, label }) =>
          <li key={outcome} className={outcome}><b className="num">{formatCoins(count)}</b> {label}</li>)}</ul>
      </section>
      <section className="card profile-stat profile-assets">
        <h2 className="kicker">Armée et patrimoine</h2>
        <dl>
          <div><dt>Captures</dt><dd className="num">{formatCoins(stats.captures)}</dd></div>
          <div><dt>Pertes</dt><dd className="num">{formatCoins(stats.lost)}</dd></div>
          <div><dt>Pièces de collection</dt><dd className="num">{formatCoins(collection)}</dd></div>
          <div><dt>Patrimoine <small title="Solde et valeur des pièces">en jetons</small></dt><dd><Price>{formatCoins(save.coins + inventoryValue(save.pieces))}</Price></dd></div>
        </dl>
      </section>
    </div>
    <div className="desktop-split profile-layout">
      <section>
        <Section title="Historique" />
        <div className="list">
          {save.history.length ? save.history.map((entry, index) =>
            <HistoryRow key={entry.id ?? index} entry={entry} onOpen={entry.id ? () => showReceipt(entry.id) : undefined} />) : <p className="empty">Aucune partie pour l’instant.</p>}
        </div>
      </section>
      <section>
        <Section title="Réglages" />
        <div className="list">
          <div className="row"><div className="grow">Apparence</div>
            <div className="mini-seg">{appearances.map(([theme, label]) =>
              <button key={theme} className={settings.theme === theme ? 'on' : ''} aria-pressed={settings.theme === theme} onClick={() => setSettings({ theme })}>{label}</button>)}</div>
          </div>
          <button className="row" type="button" role="switch" aria-checked={settings.sound} onClick={() => setSettings({ sound: !settings.sound })}>
            <div className="grow">Sons</div><span className={`switch ${settings.sound ? 'on' : ''}`} />
          </button>
          <button className="row" type="button" role="switch" aria-checked={settings.devMode} onClick={() => setSettings({ devMode: !settings.devMode })}>
            <div className="grow">Mode dev<div className="s">Jetons illimités</div></div><span className={`switch ${settings.devMode ? 'on' : ''}`} />
          </button>
          <button className="row" type="button" disabled={busy} onClick={() => void run({ name: 'clandestineTest' })}>
            <div className="grow">Déclencher une partie clandestine<div className="s">30 jetons de test</div></div>
          </button>
        </div>
      </section>
    </div>
  </>
}
