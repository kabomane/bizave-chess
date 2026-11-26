import engine from './engine'
import { calibratedLevel, calibratedNodeBudget, decorationPreference, type AutomateTurn } from './automate'
import { seededRandom } from '../game/economy'

self.onmessage = ({ data }: MessageEvent<AutomateTurn>) => {
  const { position, elo, decorations, seed } = data
  const result = engine.choose(position, calibratedLevel(elo, seededRandom(seed ^ 0x3a8bcd)), {
    maxNodes: calibratedNodeBudget(elo),
    random: seededRandom(seed ^ 0x35b22c),
    prefer: decorationPreference(decorations, seededRandom(seed ^ 0x5c04e4)),
  })
  self.postMessage(result?.move ?? null)
}
