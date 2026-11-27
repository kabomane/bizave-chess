import { automateMove, type AutomateTurn } from './automate'
import { seededRandom } from '../game/economy'

self.onmessage = ({ data }: MessageEvent<AutomateTurn>) => {
  const { position, elo, decorations, seed, lastTo } = data
  const move = automateMove(position, elo, {
    level: seededRandom(seed ^ 0x3a8bcd),
    move: seededRandom(seed ^ 0x35b22c),
    book: seededRandom(seed ^ 0x6b0a1f),
    cosmetic: seededRandom(seed ^ 0x5c04e4),
  }, decorations, lastTo)
  self.postMessage(move ?? null)
}
