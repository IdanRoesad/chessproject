import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { toPgn } from './pgn'
import { isWorthSaving, outcome, outcomeText, type SavedGame } from './record'

const game = (moves: string[], extra: Partial<SavedGame> = {}): SavedGame => ({
  id: 'abc',
  createdAt: new Date(2026, 0, 5, 12).getTime(),
  color: 'w',
  rating: 1500,
  moves,
  resigned: false,
  ...extra,
})

const foolsMate = ['f2f3', 'e7e5', 'g2g4', 'd8h4']

const load = (pgn: string) => {
  const chess = new Chess()
  chess.loadPgn(pgn)
  return chess.history()
}

describe('record', () => {
  it('derives the result from the moves or a resignation', () => {
    expect(outcome(game(foolsMate))).toBe('0-1')
    expect(outcomeText(game(foolsMate))).toBe('You lost')
    expect(outcomeText(game(foolsMate, { color: 'b' }))).toBe('You won')
    expect(outcome(game(['e2e4']))).toBe('*')
    expect(outcomeText(game(['e2e4'], { resigned: true }))).toBe('You resigned')
    expect(outcome(game(['e2e4'], { color: 'b', resigned: true }))).toBe('1-0')
  })

  it('waits for the player to move before saving', () => {
    expect(isWorthSaving('w', [])).toBe(false)
    expect(isWorthSaving('w', ['e2e4'])).toBe(true)
    expect(isWorthSaving('b', ['e2e4'])).toBe(false)
  })
})

describe('toPgn', () => {
  it('writes headers and moves that load back', () => {
    const pgn = toPgn(game(foolsMate))
    expect(pgn).toContain('[Date "2026.01.05"]')
    expect(pgn).toContain('[White "You"]')
    expect(pgn).toContain('[Black "Stockfish 1500"]')
    expect(pgn).toContain('[Result "0-1"]')
    expect(pgn.trim().endsWith('Qh4# 0-1')).toBe(true)
    expect(load(pgn)).toEqual(['f3', 'e5', 'g4', 'Qh4#'])
  })

  it('ends with the result exactly once, including unfinished games', () => {
    // Once in the Result header and once after the moves.
    expect(toPgn(game(['e2e4'], { resigned: true })).match(/0-1/g)).toHaveLength(2)
    expect(toPgn(game(['e2e4'])).trim().endsWith('e4 *')).toBe(true)
  })

  it('keeps moves separated after comments', () => {
    const moves = ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6', 'h5f7']
    // Scores chosen so that 2.Qh5 and 3...Nf6 are the moves that get comments.
    const positions = [0, 0, 0, 400, -400, 400, 99_999, -100_000].map((score, i) => ({
      score,
      best: i === 2 ? 'g1f3' : i === 5 ? 'g7g6' : null,
      pv: [],
    }))
    const pgn = toPgn(game(moves), positions)
    expect(pgn).toContain('{Blunder. Best was Nf3.} Nc6 3.')
    expect(pgn).toContain('{Blunder. Best was g6.} 4. Qxf7#')
    expect(load(pgn)).toHaveLength(moves.length)
  })

  it('comments weak moves with the better one', () => {
    const positions = [
      { score: 30, best: 'e2e4', pv: [] },
      { score: 400, best: 'e7e5', pv: [] },
    ]
    const pgn = toPgn(game(['f2f3']), positions)
    expect(pgn).toContain('{Blunder. Best was e4.}')
    expect(load(pgn)).toEqual(['f3'])
  })
})
