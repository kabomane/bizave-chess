import assert from 'node:assert/strict'
import test from 'node:test'
import { BOARD_THEMES, rollBotBoardTheme } from '../src/game/boardThemes.ts'

test('l’Automate tire un terrain premium dans 30 % des cas et les choisit à parts égales', () => {
  const probabilitySamples = Array.from({ length: 100 }, (_, index) => (index + .5) / 100)
  assert.equal(probabilitySamples.filter(sample => rollBotBoardTheme(() => sample)).length, 30)
  assert.equal(rollBotBoardTheme(() => .30), undefined)

  const premium = Object.keys(BOARD_THEMES).filter(theme => BOARD_THEMES[theme].price > 0)
  const draws = premium.map((_, index) => {
    const randomValues = [.1, (index + .5) / premium.length]
    return rollBotBoardTheme(() => randomValues.shift())
  })
  assert.deepEqual(draws, premium)
})
