import { describe, expect, it } from 'vitest'
import type { PositionEval, Quality } from '../analysis/grade'
import { MATE_SCORE } from '../engine/uciParse'
import { moveFacts } from '../facts/moveFacts'
import { explain, NO_REASON } from './templates'

// Evaluations are written by hand so the tests do not depend on the engine.
const position = (score: number, line: string): PositionEval => {
  const pv = line ? line.split(' ') : []
  return { score, best: pv[0] ?? null, pv }
}

function explainLast(game: string, before: PositionEval, after: PositionEval, quality: Quality) {
  const moves = game.split(' ')
  return explain(moveFacts(moves, moves.length - 1, before, after, quality))
}

describe('explain', () => {
  it('reports a piece left to be taken', () => {
    const result = explainLast(
      'e2e4 e7e5 d1h5 b8c6 h5e5',
      position(0, 'f1c4 g7g6 h5f3 g8f6'),
      position(900, 'c6e5 g1f3 e5f3 g2f3'),
      'blunder',
    )
    expect(result.summary).toBe('Qxe5+ is a blunder. The engine preferred Bc4.')
    expect(result.reasons).toContain('The queen on e5 is undefended: Black can play Nxe5.')
    expect(result.reasons.join(' ')).toMatch(/White ends up losing 8 points of material/)
  })

  it('reports an allowed mate', () => {
    const result = explainLast(
      'f2f3 e7e5 g2g4',
      position(-100, 'd2d4 e5d4'),
      position(MATE_SCORE - 1, 'd8h4'),
      'blunder',
    )
    expect(result.reasons).toEqual(['It lets Black force mate in 1: Qh4#.'])
    expect(result.objective).not.toBeNull()
  })

  it('reports a missed mate', () => {
    const result = explainLast(
      'e2e4 e7e5 f1c4 b8c6 d1h5 g8f6 d2d3',
      position(MATE_SCORE - 1, 'h5f7'),
      position(100, 'g7g6 h5f3'),
      'blunder',
    )
    expect(result.reasons).toContain('Qxf7# started a forced mate in 1.')
  })

  it('reports a free piece that was not taken', () => {
    const result = explainLast(
      'e2e4 e7e5 g1f3 d8g5 a2a3',
      position(800, 'f3g5 b8c6 g5f3 g8f6'),
      position(0, 'g5g6 b1c3'),
      'blunder',
    )
    expect(result.reasons).toContain('Nxg5 takes the queen on g5, which was there to be won.')
  })

  it('says so when no reason is detected, and keeps contrasts apart', () => {
    const result = explainLast(
      'a2a3',
      position(30, 'g1f3 d7d5 d2d4'),
      position(60, 'd7d5 d2d4 g8f6'),
      'inaccuracy',
    )
    expect(result.reasons).toEqual([NO_REASON])
    expect(result.notes).toEqual(['Nf3 develops a knight.', 'Nf3 increases control of the center.'])
  })

  it('describes what a best move did and what to aim for', () => {
    const result = explainLast('g1f3', position(30, 'g1f3 d7d5'), position(-30, 'd7d5 d2d4'), 'best')
    expect(result.summary).toBe("Nf3 is the engine's choice.")
    expect(result.reasons).toEqual(['Nf3 develops a knight.', 'Nf3 increases control of the center.'])
    expect(result.notes).toEqual([])
    expect(result.objective).toBe('Develop the knight on b1, bishop on c1 and bishop on f1, and castle.')
  })

  it('does not ask to rescue a piece in the middle of an even trade', () => {
    const result = explainLast(
      'e2e4 d7d5 b1c3 d5e4 c3e4',
      position(20, 'c3e4 g8f6'),
      position(-20, 'g8f6 e4f6'),
      'best',
    )
    expect(result.objective).not.toMatch(/threat/)
    const trade = explainLast(
      'e2e4 g8f6 b1c3 d7d5 e4d5 f6d5 c3d5',
      position(20, 'c3d5 d8d5'),
      position(-20, 'd8d5 d2d4'),
      'best',
    )
    expect(trade.objective).not.toMatch(/knight on d5/)
  })

  it('gives no objective once the game is over', () => {
    const result = explainLast(
      'f2f3 e7e5 g2g4 d8h4',
      position(MATE_SCORE - 1, 'd8h4'),
      position(-MATE_SCORE, ''),
      'best',
    )
    expect(result.objective).toBeNull()
  })
})
