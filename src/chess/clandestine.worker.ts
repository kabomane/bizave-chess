import type { SportJob, TimedMove, Timeline } from '../game/clandestine'
import { simulateClandestine } from '../game/clandestineSport'

export type SportResponse = { timeline: Timeline } | { failed: true }
export type SportMessage = SportResponse | { progress: TimedMove[] }

self.onmessage = ({ data }: MessageEvent<SportJob>) => {
  try {
    const timeline = simulateClandestine(data, progress => self.postMessage({ progress } satisfies SportMessage))
    self.postMessage({ timeline } satisfies SportResponse)
  } catch {
    self.postMessage({ failed: true } satisfies SportResponse)
  }
}
