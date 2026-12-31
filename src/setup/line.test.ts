import { describe, expect, it } from 'vitest'
import { START_FEN } from './position'
import { back, forward, goTo, newLine, playMove } from './line'

describe('line', () => {
  const line = newLine(START_FEN, ['e2e4', 'e7e5', 'g1f3'], 2)

  it('splits what is shown from what is ahead', () => {
    expect(line).toEqual({ start: START_FEN, moves: ['e2e4', 'e7e5'], ahead: ['g1f3'] })
  })

  it('goes back and forward', () => {
    const earlier = back(back(line))
    expect(earlier).toEqual({ start: START_FEN, moves: [], ahead: ['e2e4', 'e7e5', 'g1f3'] })
    expect(back(earlier)).toBe(earlier)
    expect(forward(earlier).moves).toEqual(['e2e4'])
    const end = forward(line)
    expect(end.ahead).toEqual([])
    expect(forward(end)).toBe(end)
  })

  it('keeps the way forward when the same move is played again, and drops it otherwise', () => {
    expect(playMove(line, 'g1f3').ahead).toEqual([])
    expect(playMove(newLine(START_FEN, ['e2e4', 'e7e5', 'g1f3'], 1), 'e7e5').ahead).toEqual(['g1f3'])
    expect(playMove(line, 'b1c3')).toEqual({ start: START_FEN, moves: ['e2e4', 'e7e5', 'b1c3'], ahead: [] })
  })

  it('jumps to any move, within range', () => {
    expect(goTo(line, 3).moves).toHaveLength(3)
    expect(goTo(line, 0).moves).toEqual([])
    expect(goTo(line, 99).moves).toHaveLength(3)
    expect(goTo(line, -4).moves).toEqual([])
  })
})
