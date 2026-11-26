import type { SportJob, Timeline } from '../game/clandestine'
import { simulateClandestine } from '../game/clandestineSport'

export type SportResponse = { timeline: Timeline } | { failed: true }

self.onmessage = ({ data }: MessageEvent<SportJob>) => {
  try {
    self.postMessage({ timeline: simulateClandestine(data) } satisfies SportResponse)
  } catch {
    self.postMessage({ failed: true } satisfies SportResponse)
  }
}
