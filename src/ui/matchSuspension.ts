import { useEffect, useState } from 'react'
import { remainingSuspension } from '../game/abandonment'

export function useMatchSuspension(suspendedUntil?: number) {
  const [now, setNow] = useState(Date.now)

  useEffect(() => {
    if (suspendedUntil === undefined) return
    let timer: number | undefined
    function tick() {
      window.clearTimeout(timer)
      const current = Date.now()
      const remaining = remainingSuspension({ suspendedUntil }, current)
      setNow(current)
      if (remaining > 0) timer = window.setTimeout(tick, Math.min(remaining, 1000))
    }
    tick()
    document.addEventListener('visibilitychange', tick)
    window.addEventListener('pageshow', tick)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', tick)
      window.removeEventListener('pageshow', tick)
    }
  }, [suspendedUntil])

  return remainingSuspension({ suspendedUntil }, now)
}

export function formatSuspension(ms: number) {
  const seconds = Math.ceil(ms / 1000)
  const minutes = Math.floor(seconds / 60) % 60
  const hours = Math.floor(seconds / 3600) % 24
  const days = Math.floor(seconds / 86400)
  const parts: string[] = []
  if (days) parts.push(`${days.toLocaleString('fr-FR')} j`)
  if (hours) parts.push(`${hours} h`)
  if (minutes) parts.push(`${minutes} min`)
  if ((days === 0 && hours === 0 && seconds % 60 > 0) || parts.length === 0) parts.push(`${seconds % 60} s`)
  return parts.join(' ')
}
