import { describe, expect, it } from 'vitest'
import { chooseOpponentMove, opponentSearch, pickMove, weakSettings } from './levels'
import type { Candidate } from './uciParse'

const candidate = (move: string, score: number, multipv: number): Candidate => ({
  move,
  score,
  multipv,
  depth: 3,
  pv: [move],
})
const result = {
  bestMove: 'e2e4',
  candidates: [candidate('e2e4', 40, 1), candidate('a2a3', -500, 2)],
}

describe('opponentSearch', () => {
  it('uses UCI_Elo from the floor upwards', () => {
    expect(opponentSearch(1320, []).options).toMatchObject({ UCI_LimitStrength: true, UCI_Elo: 1320 })
  })

  it('turns UCI_Elo off below the floor and asks for several moves', () => {
    expect(opponentSearch(800, []).options).toMatchObject({ UCI_LimitStrength: false, MultiPV: 8 })
  })

  it('makes lower ratings search shallower and err more', () => {
    const low = weakSettings(400)
    const high = weakSettings(1200)
    expect(low.depth).toBeLessThan(high.depth)
    expect(low.temperature).toBeGreaterThan(high.temperature)
    expect(low.randomMoveChance).toBeGreaterThan(high.randomMoveChance)
  })
})

describe('chooseOpponentMove', () => {
  const sequence = (...values: number[]) => () => values.shift()!

  it('plays the engine move at supported ratings', () => {
    expect(chooseOpponentMove(2000, result, ['h2h4'])).toBe('e2e4')
  })

  it('sometimes plays any legal move at low ratings', () => {
    expect(chooseOpponentMove(400, result, ['h2h3', 'h2h4'], sequence(0, 0.9))).toBe('h2h4')
  })

  it('weights candidates by score', () => {
    expect(chooseOpponentMove(1200, result, ['h2h4'], sequence(0.5, 0.5))).toBe('e2e4')
    expect(chooseOpponentMove(1200, result, ['h2h4'], sequence(0.5, 0.99999))).toBe('a2a3')
  })
})

describe('pickMove', () => {
  const sequence = (...values: number[]) => () => values.shift()!

  it('reports how the move was picked', () => {
    expect(pickMove(2000, result, ['h2h4']).choice).toEqual({ kind: 'limited' })
    expect(pickMove(400, result, ['h2h4'], sequence(0, 0)).choice).toEqual({ kind: 'random' })
    expect(pickMove(1200, result, ['h2h4'], sequence(0.5, 0.99999)).choice).toEqual({
      kind: 'ranked',
      rank: 2,
      of: 2,
    })
  })
})
