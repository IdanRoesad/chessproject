import 'fake-indexeddb/auto'
import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { replay } from '../game/rules'
import { closeDatabase, deleteReview, listGames, listHabitGames, loadAnalysis, saveReview } from '../storage/db'
import { START_FEN } from '../setup/position'
import { analyzeReview } from './analyze'
import { BOOK_LINES, bookPlies } from './book'
import { labelGame, moveAccuracy } from './labels'
import { readPgn, splitGames } from './pgnImport'
import { habitsBlocker, newReview, type ReviewPosition, type ReviewRun } from './review'
import { offered } from './sacrifice'

const uci = (sans: string, start?: string) => {
  const chess = new Chess(start)
  return sans.split(' ').map((san) => chess.move(san).lan)
}

/** A position scored for the side to move, preferring `best`, with the next best scored `next`. */
const at = (score: number, best: string | null = null, next: number | null = null): ReviewPosition => ({
  score,
  best,
  pv: best ? [best] : [],
  second: next === null ? null : { move: 'a2a3', score: next },
})
const run = (positions: ReviewPosition[], accepted: ReviewRun['accepted'] = {}): ReviewRun => ({
  depth: 1,
  positions,
  accepted,
})

describe('PGN import', () => {
  const two = `[Event "A"]
[White "Ana"]
[Black "Bo"]
[Result "1-0"]
[Date "2026.12.01"]

1. e4 {[%clk 1:00]} e5 $1 (1... c5 2. Nf3) 2. Nf3 1-0

[Event "B"]
[White "Cy"]

1. d4 d5 2. Ke3 *
`

  it('splits a file and reads each game, keeping the ones that are wrong', () => {
    const result = readPgn(two)
    if ('error' in result) throw new Error(result.error)
    expect(result.games).toHaveLength(2)
    const [first, second] = result.games
    expect('game' in first && first.game.headers).toMatchObject({ white: 'Ana', black: 'Bo', result: '1-0', date: '2026.12.01' })
    expect('game' in first && first.game.moves).toEqual(['e2e4', 'e7e5', 'g1f3'])
    expect('error' in second && second.error).toBe('"Ke3" is not a legal move (around move 2). Check that move in the PGN.')
  })

  it('splits games without headers, and reads a byte order mark and zero castling', () => {
    expect(splitGames('1. e4 e5 1-0 1. d4 d5 0-1')).toHaveLength(2)
    expect(splitGames('1. e4 { a draw? 1/2-1/2 no } e5 *')).toHaveLength(1)
    const result = readPgn('﻿[Event "x"]\r\n\r\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. 0-0 *')
    expect('games' in result && 'game' in result.games[0] && result.games[0].game.moves.at(-1)).toBe('e1g1')
  })

  it('reads a starting position', () => {
    const fen = '4k3/8/8/8/8/8/4P3/4K3 b - - 0 7'
    const result = readPgn(`[SetUp "1"]\n[FEN "${fen}"]\n\n7... Kd7 8. e4 *`)
    expect('games' in result && 'game' in result.games[0] && result.games[0].game.start).toBe(fen)
  })

  it('explains what is wrong', () => {
    const error = (text: string) => {
      const result = readPgn(text)
      if ('error' in result) return result.error
      return 'error' in result.games[0] ? result.games[0].error : null
    }
    expect(error('  ')).toBe('Paste a PGN or choose a .pgn file first.')
    expect(error('[White "A"]\n\n*')).toBe('This game has no moves to review.')
    expect(error('[Variant "Chess960"]\n\n1. e4 *')).toContain('Chess960')
    expect(error('1. e4 e5 {never closed')).toContain('never closed')
    expect(error('hello there')).toContain('not a legal move')
  })
})

describe('book', () => {
  it('holds only legal lines', () => {
    for (const line of BOOK_LINES) expect(() => uci(line), line).not.toThrow()
  })

  it('ends at the first unknown position and ignores set-up games', () => {
    expect(bookPlies(START_FEN, uci('e4 e5 Nf3 Nc6 a3 Nf6'))).toBe(4)
    expect(bookPlies('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', ['e2e4'])).toBe(0)
  })
})

describe('labels', () => {
  const label = (moves: string[], positions: ReviewPosition[], start = START_FEN, accepted: ReviewRun['accepted'] = {}) =>
    labelGame(start, moves, run(positions, accepted))

  it('grades by the winning chance lost', () => {
    // Out of book from the first move.
    const move = uci('a3')
    const after = (score: number) => label(move, [at(0, 'e2e4', 0), at(score)])[0].label
    expect(label(move, [at(0, 'a2a3', 0), at(0)])[0].label).toBe('best')
    expect(after(10)).toBe('excellent')
    expect(after(40)).toBe('good')
    expect(after(80)).toBe('inaccuracy')
    expect(after(130)).toBe('mistake')
    expect(after(300)).toBe('blunder')
  })

  it('marks book and forced moves', () => {
    expect(label(uci('e4'), [at(30, 'e2e4', 25), at(-30)])[0].label).toBe('book')
    const start = '7k/8/8/8/8/8/1r6/K7 w - - 0 1'
    expect(label(['a1b2'], [at(0, 'a1b2'), at(0)], start)[0].label).toBe('forced')
  })

  it('marks the only move as great, but not a plain recapture', () => {
    const start = '4k3/8/8/8/8/8/P7/4K3 w - - 0 1'
    const [only] = label(['a2a4'], [at(300, 'a2a4', 0), at(-300)], start)
    expect(only.label).toBe('great')
    expect(only.checks!.map((c) => c.text).join(' ')).toContain('Only move')
    // Another move does nearly as well.
    expect(label(['a2a4'], [at(300, 'a2a4', 250), at(-300)], start)[0].label).toBe('best')

    const moves = uci('a3 h6 a4 g5 a5 b5 axb6 axb6')
    const positions = moves.map((m) => at(0, m, -400))
    expect(label(moves, [...positions, at(0)])[7].label).toBe('best')
  })

  describe('brilliant', () => {
    // A bishop given up on f7, where only the king can take it.
    const moves = uci('e4 e5 Nf3 Nc6 Bc4 Bc5 Bxf7+')
    const index = moves.length - 1
    // Taken by the king, and the bishop is not won back at once.
    const accepted = { [index]: { score: -50, best: 'd2d3', pv: ['d2d3'] } }
    const positions = (before: number, next: number, after: number) => [
      ...moves.slice(0, index).map((m) => at(0, m, 0)),
      at(before, moves[index], next),
      at(after),
    ]
    const judge = (p: ReviewPosition[], a: ReviewRun['accepted'] = accepted) => label(moves, p, START_FEN, a)[index]

    it('finds the offer', () => {
      expect(offered(replay(moves.slice(0, index)), moves[index])).toMatchObject({ piece: 'b', square: 'f7', points: 2 })
    })

    it('is a sound sacrifice in a position not already won', () => {
      const found = judge(positions(100, 40, -100))
      expect(found.label).toBe('brilliant')
      expect(found.checks).toHaveLength(5)
    })

    it('is not brilliant when already won, unsound, or unverified', () => {
      expect(judge(positions(600, 500, -600)).label).not.toBe('brilliant')
      expect(judge(positions(-200, -300, 200)).label).not.toBe('brilliant')
      expect(judge(positions(100, 40, -100), {}).label).not.toBe('brilliant')
    })
  })

  it('does not call giving up a single pawn a sacrifice worth the name', () => {
    const offer = offered(replay(uci('e4 e5')), 'f2f4')
    expect(offer!.points).toBe(1)
  })

  it('scores accuracy from 0 to 100', () => {
    expect(moveAccuracy(0)).toBeCloseTo(100, 0)
    expect(moveAccuracy(20)).toBeLessThan(50)
    expect(moveAccuracy(100)).toBe(0)
  })
})

describe('analysis and storage', () => {
  const engine = {
    async search({ moves }: { moves: string[] }) {
      const move = replay(moves).moves({ verbose: true })[0].lan
      return { bestMove: move, candidates: [{ move, score: 0, multipv: 1, depth: 1, pv: [move] }] }
    },
  }
  const game = { start: START_FEN, moves: uci('e4 e5 Nf3') }

  it('analyzes every position, and carries on after being stopped', async () => {
    const abort = new AbortController()
    let partial: ReviewRun | null = null
    const stopped = await analyzeReview(game, 1, null, engine, abort.signal, (r) => {
      partial = r
      if (r.positions.length === 2) abort.abort()
    })
    expect(stopped).toBeNull()

    let searches = 0
    const counted = { search: (request: { moves: string[] }) => (searches++, engine.search(request)) }
    const done = await analyzeReview(game, 1, partial, counted, new AbortController().signal, () => {})
    expect(done!.positions).toHaveLength(4)
    expect(searches).toBe(2)
  })

  it('counts a review in the habits only when asked', async () => {
    const done = (await analyzeReview(game, 1, null, engine, new AbortController().signal, () => {}))!
    const review = {
      ...newReview(
        { ...game, pgn: '', headers: { white: 'Me', black: 'Them', result: '1-0', date: '2026.12.01', event: '' } },
        'w',
      ),
      done,
    }
    await saveReview(review)
    expect(await listHabitGames()).toEqual([])

    await saveReview({ ...review, includeInHabits: true })
    expect(await listHabitGames()).toMatchObject([{ id: review.id, color: 'w', imported: { opponent: 'Them' } }])
    expect((await loadAnalysis(review.id)).positions).toHaveLength(4)
    // It is not one of the games played here.
    expect(await listGames()).toEqual([])
    expect(habitsBlocker({ ...review, side: 'both' })).not.toBeNull()

    await deleteReview(review.id)
    expect(await listHabitGames()).toEqual([])
    await closeDatabase()
  })
})
