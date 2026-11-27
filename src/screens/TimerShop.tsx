import { useState } from 'react'
import { effectiveBonus, EQUIPMENT_USES, equipped, INCREMENT_CATALOG, TIMER_CATALOG } from '../game/timers'
import { useApp } from '../ui/context'
import { FullScreen } from '../ui/FullScreen'
import { duration, formatCoins, percent, Price } from '../ui/primitives'
import { PurchaseButton } from '../ui/PurchaseButton'

function incrementLabel(incrementMs: number) {
  return `+${incrementMs / 1000} s`
}

export function TimerShop() {
  const { coinBalance, save } = useApp()
  return <div className="workshop-ranges">
    <section className="shop-range" aria-labelledby="timer-catalog-title">
      <h2 className="h2 mb-2" id="timer-catalog-title">Chronomètres</h2>
      <p className="muted mb-3">{EQUIPMENT_USES} parties par exemplaire.</p>
      <div className="list">
        {TIMER_CATALOG.map(timer => <div className="row" key={timer.type}>
          <div className="grow">
            <div className="t">{duration(timer.durationMs)}</div>
            <div className="s">{percent(timer.bonusPercent)} · {save.timers.owned.filter(item => item.type === timer.type).length} en réserve</div>
          </div>
          <PurchaseButton className="pricebtn num" command={{ name: 'buyTimer', type: timer.type }} disabled={coinBalance < timer.price}
            label={`Acheter le chrono ${duration(timer.durationMs)} · ${formatCoins(timer.price)} jetons`}>
            <Price>{formatCoins(timer.price)}</Price>
          </PurchaseButton>
        </div>)}
      </div>
    </section>
    <section className="shop-range" aria-labelledby="increment-catalog-title">
      <h2 className="h2 mb-2" id="increment-catalog-title">Incrémenteurs</h2>
      <p className="muted mb-3">{EQUIPMENT_USES} parties par exemplaire. Ajoute du temps après tes coups et réduit le bonus du chrono.</p>
      <div className="list">
        {INCREMENT_CATALOG.map(increment => <div className="row" key={increment.type}>
          <div className="grow">
            <div className="t">{incrementLabel(increment.incrementMs)}</div>
            <div className="s">Par coup · {save.increments.owned.filter(item => item.type === increment.type).length} en réserve</div>
          </div>
          <PurchaseButton className="pricebtn num" command={{ name: 'buyIncrement', type: increment.type }} disabled={coinBalance < increment.price}
            label={`Acheter l’incrémenteur ${incrementLabel(increment.incrementMs)} · ${formatCoins(increment.price)} jetons`}>
            <Price>{formatCoins(increment.price)}</Price>
          </PurchaseButton>
        </div>)}
      </div>
    </section>
  </div>
}

function usesLabel(remainingUses: number) {
  return `${remainingUses} / ${EQUIPMENT_USES} parties`
}

export function TimerEquipment() {
  const { save, busy, run, go, clearError } = useApp()
  const [picker, setPicker] = useState<'timer' | 'increment' | null>(null)
  const timer = equipped(save.timers)
  const increment = timer && equipped(save.increments)
  const pickingTimer = picker === 'timer'
  const current = (pickingTimer ? timer : increment)?.id ?? null
  const options = pickingTimer
    ? save.timers.owned.filter(item => item.remainingUses > 0).map(item => ({
      ...item, label: duration(item.durationMs), bonus: effectiveBonus(item, increment?.incrementMs),
    }))
    : picker === 'increment' && timer ? save.increments.owned.filter(item => item.remainingUses > 0).map(item => ({
      ...item, label: incrementLabel(item.incrementMs), bonus: effectiveBonus(timer, item.incrementMs),
    })) : []

  function open(kind: 'timer' | 'increment') {
    clearError()
    setPicker(kind)
  }

  async function choose(id: number | null) {
    if (id === current || (await run({ name: pickingTimer ? 'equipTimer' : 'equipIncrement', id })).changed) setPicker(null)
  }

  return <>
    <div className="prep-timing">
      <button className="btn line block" type="button" aria-haspopup="dialog" onClick={() => open('timer')}>
        Chronomètre {timer && <span className="num muted">{duration(timer.durationMs)}</span>}
      </button>
      <button className="btn line block" type="button" aria-haspopup="dialog" onClick={() => open('increment')}>
        <span aria-hidden="true">Incr.</span><span className="sr-only">Incrémenteur</span>
        {increment && <span className="num muted">{incrementLabel(increment.incrementMs)}</span>}
      </button>
    </div>
    {picker && <FullScreen key={picker} title={pickingTimer ? 'Chronomètre' : 'Incrémenteur'} close={() => setPicker(null)}>
      {pickingTimer || timer ? <>
        <button className={`opt${current === null ? ' on' : ''}`} type="button" aria-pressed={current === null}
          disabled={busy} onClick={() => void choose(null)}>
          <span className="grow">{pickingTimer ? 'Sans chrono' : 'Sans incrément'}</span>
          {!pickingTimer && timer && <span className="num muted">{percent(timer.bonusPercent)} à la victoire</span>}
        </button>
        {options.map(item => <button className={`opt${item.id === current ? ' on' : ''}`} key={item.id}
          type="button" aria-pressed={item.id === current} disabled={busy} onClick={() => void choose(item.id)}>
          <span className="grow"><span className="t">{item.label}</span><span className="s block">{usesLabel(item.remainingUses)}</span></span>
          <span className="num muted">{percent(item.bonus)} à la victoire</span>
        </button>)}
        {!options.length && <>
          <p className="empty">{pickingTimer ? 'Aucun chronomètre en réserve.' : 'Aucun incrémenteur en réserve.'}</p>
          <div className="acts"><button className="btn line block" type="button" onClick={() => go('shop', 'chronometres')}>Aller à la boutique</button></div>
        </>}
      </> : <>
        <p className="detail-meta">Équipe un chronomètre pour utiliser un incrémenteur.</p>
        <div className="acts"><button className="btn line block" type="button" onClick={() => open('timer')}>Choisir un chronomètre</button></div>
      </>}
    </FullScreen>}
  </>
}
