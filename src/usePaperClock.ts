import { useEffect, useEffectEvent, useState } from 'react'
import { isTesting, type Paper } from './practice.ts'

// Practice measures visible time. Exams always use the original wall-clock deadline.
export function usePaperClock(paper: Paper, paused: boolean, onElapsed: (delta: number) => void, onExpired: (now: number) => void) {
  const [now, setNow] = useState(Date.now)
  const elapsed = useEffectEvent(onElapsed)
  const expired = useEffectEvent(onExpired)
  const { deadline, submitted } = paper
  const testing = isTesting(paper)
  useEffect(() => {
    if (submitted || (paused && !testing)) return
    let last = Date.now()
    function tick() {
      const time = Date.now()
      const delta = Math.max(0, Math.floor((time - last) / 1000))
      last += delta * 1000
      if (testing) {
        setNow(time)
        if (time >= deadline!) expired(time)
      } else if (delta && !document.hidden) elapsed(delta)
    }
    function visibility() { last = Date.now(); tick() }
    tick()
    const interval = setInterval(tick, 1000)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      clearInterval(interval)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [deadline, submitted, testing, paused])
  return now
}
