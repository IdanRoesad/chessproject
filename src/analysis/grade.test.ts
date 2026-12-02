import { describe, expect, it } from 'vitest'
import { MATE_SCORE } from '../engine/uciParse'
import { evaluatePosition } from './evaluate'
import { formatScore, gradeGame, gradeMove, winChance, type PositionEval } from './grade'

const position = (score: number, best: string | null = 'e2e4'): PositionEval => ({
  score,
  best,
  pv: best ? [best] : [],
})

describe('winChance', () => {
  it('is even at zero, symmetric, and certain for mates', () => {
    expect(winChance(0)).toBe(50)
    expect(winChance(200) + winChance(-200)).toBeCloseTo(100)
    expect(winChance(MATE_SCORE - 3)).toBe(100)
    expect(winChance(-MATE_SCORE + 3)).toBe(0)
  })
})

describe('gradeMove', () => {
  // `after` is scored for the opponent, so a positive number is bad for the mover.
  const grade = (after: number, before = 0) => gradeMove('a2a3', position(before), position(after)).quality

  it('labels by the drop in winning chances', () => {
    expect(grade(0)).toBe('good')
    expect(grade(70)).toBe('inaccuracy')
    expect(grade(130)).toBe('mistake')
    expect(grade(300)).toBe('blunder')
  })

  it('forgives centipawn losses in an already decided position', () => {
    expect(grade(-900, 1200)).toBe('good')
  })

  it('treats missing a forced mate for a level position as a blunder', () => {
    expect(grade(0, MATE_SCORE - 2)).toBe('blunder')
  })

  it("calls the engine's move best even if the next search disagrees", () => {
    expect(gradeMove('e2e4', position(0), position(300)).quality).toBe('best')
  })

  it('calls any checkmating move best', () => {
    const result = gradeMove('a2a3', position(MATE_SCORE - 1), position(-MATE_SCORE, null))
    expect(result).toMatchObject({ quality: 'best', after: 100 })
  })

  it('grades only moves with both positions analyzed', () => {
    expect(gradeGame(['e2e4', 'e7e5'], [])).toEqual([])
    expect(gradeGame(['e2e4', 'e7e5'], [position(0), position(0)])).toHaveLength(1)
  })
})

describe('formatScore', () => {
  it("shows scores from White's side", () => {
    expect(formatScore(45, 'w')).toBe('+0.45')
    expect(formatScore(45, 'b')).toBe('-0.45')
    expect(formatScore(MATE_SCORE - 3, 'b')).toBe('-M3')
    expect(formatScore(-MATE_SCORE, 'w')).toBe('-Mate')
  })
})

describe('evaluatePosition', () => {
  const unused = { search: () => Promise.reject(new Error('should not search')) }

  it('scores finished positions without the engine', async () => {
    const mate = ['f2f3', 'e7e5', 'g2g4', 'd8h4']
    await expect(evaluatePosition(unused, mate)).resolves.toEqual({ score: -MATE_SCORE, best: null, pv: [] })
  })
})
