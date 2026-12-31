import { describe, expect, it } from 'vitest'
import type { PositionEval, Quality } from '../analysis/grade'
import { MATE_SCORE } from '../engine/uciParse'
import { moveFacts } from '../facts/moveFacts'
import { stripTags, type Voice } from './notation'
import { explain, NO_REASON, reasonText } from './templates'

// Evaluations are written by hand so the tests do not depend on the engine.
const position = (score: number, line: string): PositionEval => {
  const pv = line ? line.split(' ') : []
  return { score, best: pv[0] ?? null, pv }
}

/** The explanation as it reads on screen. */
function explainLast(
  game: string,
  before: PositionEval,
  after: PositionEval,
  quality: Quality,
  voice: Voice = { style: 'plain' },
) {
  const moves = game.split(' ')
  const found = explain(moveFacts(moves, moves.length - 1, before, after, quality), voice)
  return {
    summary: stripTags(found.summary),
    reasons: found.reasons.map((r) => stripTags(reasonText(r, voice.style))),
    notes: found.notes.map(stripTags),
    objective: found.objective && stripTags(found.objective),
  }
}

describe('explain', () => {
  it('reports a piece left to be taken', () => {
    const result = explainLast(
      'e2e4 e7e5 d1h5 b8c6 h5e5',
      position(0, 'f1c4 g7g6 h5f3 g8f6'),
      position(900, 'c6e5 g1f3 e5f3 g2f3'),
      'blunder',
    )
    expect(result.summary).toBe(
      'Queen captures the pawn on e5, check was a big mistake. The computer preferred: Bishop from f1 to c4.',
    )
    expect(result.reasons).toContain(
      'The queen on e5 has nothing protecting it. Black may reply: knight captures the queen on e5.',
    )
    expect(result.reasons.join(' ')).toMatch(/White may end up 8 points of pieces down: 1\. White: queen captures the pawn on e5, check\. 2\. Black:/)
  })

  it('reports an allowed mate', () => {
    const result = explainLast(
      'f2f3 e7e5 g2g4',
      position(-100, 'd2d4 e5d4'),
      position(MATE_SCORE - 1, 'd8h4'),
      'blunder',
    )
    expect(result.reasons).toEqual([
      'This lets Black force checkmate in 1. 1. Black: queen to h4, checkmate.',
    ])
    expect(result.objective).not.toBeNull()
  })

  it('reports a missed mate', () => {
    const result = explainLast(
      'e2e4 e7e5 f1c4 b8c6 d1h5 g8f6 d2d3',
      position(MATE_SCORE - 1, 'h5f7'),
      position(100, 'g7g6 h5f3'),
      'blunder',
    )
    expect(result.reasons).toContain(
      'Queen captures the pawn on f7, checkmate would have started a forced checkmate in 1.',
    )
  })

  it('reports a free piece that was not taken', () => {
    const result = explainLast(
      'e2e4 e7e5 g1f3 d8g5 a2a3',
      position(800, 'f3g5 b8c6 g5f3 g8f6'),
      position(0, 'g5g6 b1c3'),
      'blunder',
    )
    expect(result.reasons).toContain(
      'Knight captures the queen on g5 wins the queen on g5, which could be taken.',
    )
  })

  it('says so when no reason is detected, and keeps contrasts apart', () => {
    const result = explainLast(
      'a2a3',
      position(30, 'g1f3 d7d5 d2d4'),
      position(60, 'd7d5 d2d4 g8f6'),
      'inaccuracy',
    )
    expect(result.reasons).toEqual([NO_REASON])
    expect(result.notes).toEqual([
      'Knight from g1 to f3 brings a knight into play.',
      'Knight from g1 to f3 gains more control of the middle of the board.',
    ])
  })

  it('describes what a best move did and what to aim for', () => {
    const result = explainLast('g1f3', position(30, 'g1f3 d7d5'), position(-30, 'd7d5 d2d4'), 'best')
    expect(result.summary).toBe('Knight from g1 to f3 was the best move.')
    expect(result.reasons).toEqual([
      'Knight from g1 to f3 brings a knight into play.',
      'Knight from g1 to f3 gains more control of the middle of the board.',
    ])
    expect(result.notes).toEqual([])
    expect(result.objective).toBe(
      'Black may reply: pawn from d7 to d5. Nothing urgent there, so bring out the knight on b1.',
    )
  })

  it('does not ask to rescue a piece in the middle of an even trade', () => {
    const result = explainLast(
      'e2e4 d7d5 b1c3 d5e4 c3e4',
      position(20, 'c3e4 g8f6'),
      position(-20, 'g8f6 e4f6'),
      'best',
    )
    expect(result.objective).not.toMatch(/protect or move|That wins/)
    const trade = explainLast(
      'e2e4 g8f6 b1c3 d7d5 e4d5 f6d5 c3d5',
      position(20, 'c3d5 d8d5'),
      position(-20, 'd8d5 d2d4'),
      'best',
    )
    expect(trade.objective).not.toMatch(/protect|That wins/)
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

  it('speaks to the user and names the opponent', () => {
    const result = explainLast(
      'e2e4 e7e5 d1h5 b8c6 h5e5',
      position(0, 'f1c4 g7g6'),
      position(900, 'c6e5 g1f3'),
      'blunder',
      { style: 'plain', viewer: 'w' },
    )
    expect(result.reasons).toContain(
      'The queen on e5 has nothing protecting it. Your opponent may reply: knight captures the queen on e5.',
    )
    expect(result.objective).toContain('Your opponent may reply:')
  })

  it('writes standard notation when asked to', () => {
    const result = explainLast(
      'f2f3 e7e5 g2g4',
      position(-100, 'd2d4 e5d4'),
      position(MATE_SCORE - 1, 'd8h4'),
      'blunder',
      { style: 'chess' },
    )
    expect(result.summary).toBe('g4 was a blunder. The computer preferred: d4.')
    expect(result.reasons).toEqual(['This lets Black force checkmate in 1. Qh4#'])
  })

  it('does not repeat the same reply in every sentence', () => {
    const result = explainLast(
      'e2e4 b8c6 d1h5 c6d4 h5e5',
      position(0, 'h5d1 g8f6'),
      position(600, 'd4c2 e1d1 c2a1'),
      'blunder',
      { style: 'plain', viewer: 'w' },
    )
    const all = [...result.reasons, result.objective].join(' ')
    expect(all.match(/may reply/g)).toHaveLength(1)
    expect(result.reasons).toContain(
      'That reply also forks (attacks at once) the king on e1 and rook on a1.',
    )
    expect(result.objective).toBe('Be ready for this reply: knight captures the pawn on c2, check.')
  })
})
