import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { replay } from '../game/rules'
import {
  allowedCastling,
  emptySetup,
  endOfGame,
  enPassantChoices,
  parseFen,
  parsePgn,
  setupOf,
  standardSetup,
  tidy,
  toChess,
  toFen,
  validate,
  START_FEN,
  type Setup,
} from './position'

const setupFrom = (fen: string): Setup => {
  const parsed = parseFen(fen)
  if ('error' in parsed) throw new Error(parsed.error)
  return parsed.setup
}

/** An empty board with the pieces given as "e1 wK" pairs. */
const board = (pieces: string[], extra: Partial<Setup> = {}): Setup => ({
  ...emptySetup(),
  pieces: Object.fromEntries(pieces.map((p) => p.split(' '))),
  ...extra,
})

const KINGS = ['e1 wK', 'e8 bK']

describe('FEN round trip', () => {
  const fens = [
    START_FEN,
    'r3k2r/pppq1ppp/2npbn2/2b1p3/2B1P3/2NPBN2/PPPQ1PPP/R3K2R w KQkq - 4 8',
    'rnbqkbnr/ppp1pppp/8/3pP3/8/8/PPPP1PPP/RNBQKBNR w KQkq d6 0 3',
    '8/8/8/4k3/8/8/4P3/4K3 b - - 12 40',
    '4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1',
  ]
  it.each(fens)('keeps %s unchanged', (fen) => {
    expect(toFen(setupFrom(fen))).toBe(fen)
  })

  it('agrees with chess.js on every position of a game', () => {
    const chess = new Chess()
    for (const san of 'e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6 f3 Be7 Qd2 O-O O-O-O'.split(' ')) {
      chess.move(san)
      const fen = chess.fen()
      expect(toFen(setupOf(chess))).toBe(fen)
      expect(new Chess(toFen(setupFrom(fen))).fen()).toBe(fen)
    }
  })

  it('fills in missing parts of a short FEN', () => {
    expect(toFen(setupFrom('4k3/8/8/8/8/8/8/4K3'))).toBe('4k3/8/8/8/8/8/8/4K3 w - - 0 1')
  })

  it.each([
    ['', 'empty'],
    ['8/8/8/8/8/8/8 w - - 0 1', '8 rows'],
    ['rrrrrrrrr/8/8/8/8/8/8/8 w - - 0 1', 'more than 8'],
    ['8/8/8/8/8/8/8/7 w - - 0 1', '7 squares'],
    ['8/8/8/8/8/8/8/8 x - - 0 1', 'side to move'],
    ['8/8/8/8/8/8/8/8 w KX - 0 1', 'castling'],
    ['8/8/8/8/8/8/8/8 w - e5 0 1', 'en passant'],
    ['8/8/8/8/8/8/8/7x w - - 0 1', 'piece letter'],
  ])('rejects "%s" with a reason', (fen, mention) => {
    const parsed = parseFen(fen)
    expect('error' in parsed && parsed.error).toContain(mention)
  })
})

describe('validation', () => {
  it('accepts the standard position and a lone pair of kings', () => {
    expect(validate(standardSetup())).toEqual([])
    expect(validate(board(KINGS))).toEqual([])
  })

  it('wants exactly one king per side', () => {
    expect(validate(board(['e1 wK']))).toEqual(['Black has no king. Each side needs exactly one.'])
    expect(validate(board([...KINGS, 'a1 wK']))).toEqual(['White has 2 kings. Each side needs exactly one.'])
    expect(validate(emptySetup())).toHaveLength(2)
  })

  it('rejects kings next to each other, also diagonally', () => {
    expect(validate(board(['e4 wK', 'e5 bK']))[0]).toMatch(/touch/)
    expect(validate(board(['e4 wK', 'f5 bK']))[0]).toMatch(/touch/)
    expect(validate(board(['e4 wK', 'g5 bK']))).toEqual([])
  })

  it('rejects pawns on the first or last row', () => {
    expect(validate(board([...KINGS, 'a1 wP']))[0]).toMatch(/first or last row \(a1\)/)
    expect(validate(board([...KINGS, 'h8 bP', 'b1 bP']))[0]).toMatch(/h8, b1|b1, h8/)
  })

  it('rejects a side that is in check when it is the other side to move', () => {
    // Black's king is attacked by the rook, and it is White's turn.
    const problems = validate(board([...KINGS, 'e4 wR']))
    expect(problems).toHaveLength(1)
    expect(problems[0]).toMatch(/black king on e8 is in check, but it is White's turn/)
    // The same position with Black to move is just a check.
    expect(validate(board([...KINGS, 'e4 wR'], { turn: 'b' }))).toEqual([])
  })

  it('is not fooled by a blocked check', () => {
    expect(validate(board([...KINGS, 'e4 wR', 'e6 bP']))).toEqual([])
  })

  it('counts pieces', () => {
    const pawns = ['a2', 'b2', 'c2', 'd2', 'e2', 'f2', 'g2', 'h2', 'a3'].map((s) => `${s} wP`)
    expect(validate(board([...KINGS, ...pawns]))).toEqual(['White has 9 pawns. The most possible is 8.'])

    const queens = ['a3', 'b3', 'c3'].map((s) => `${s} wQ`)
    const eight = ['a2', 'b2', 'c2', 'd2', 'e2', 'f2', 'g2', 'h2'].map((s) => `${s} wP`)
    // Eight pawns and two extra queens would need ten pawns in all.
    expect(validate(board([...KINGS, ...eight, ...queens]))[0]).toMatch(/8 pawns and 2 extra pieces/)
    // Two extra queens from two missing pawns is possible.
    expect(validate(board([...KINGS, ...eight.slice(2), ...queens]))).toEqual([])

    const crowd = [...'abcdefgh'].flatMap((f) => ['2', '3', '4'].map((r) => `${f}${r} wN`)).slice(0, 17)
    expect(validate(board([...KINGS, ...crowd]))[0]).toBe('White has 18 pieces. The most possible is 16.')
  })

  it('reports every problem at once', () => {
    const problems = validate(board(['e4 wK', 'e5 bK', 'a1 wP']))
    expect(problems).toHaveLength(3)
    expect(problems.join(' ')).toMatch(/touch.*first or last row.*is in check/)
  })
})

describe('castling', () => {
  it('follows the pieces', () => {
    expect(allowedCastling(standardSetup().pieces)).toEqual({ K: true, Q: true, k: true, q: true })
    const moved = board([...KINGS, 'a1 wR', 'h1 wR', 'h8 bR'])
    expect(allowedCastling(moved.pieces)).toEqual({ K: true, Q: true, k: true, q: false })
    expect(allowedCastling(board(['d1 wK', 'a1 wR', 'e8 bK']).pieces)).toEqual({ K: false, Q: false, k: false, q: false })
  })

  it('rejects a right the pieces do not allow, and tidy drops it', () => {
    const setup = board([...KINGS, 'h1 wR'], { castling: { K: true, Q: true, k: false, q: false } })
    expect(validate(setup)).toEqual(['White cannot castle queenside: the king must be on e1 and a rook on a1.'])
    expect(validate(tidy(setup))).toEqual([])
    expect(tidy(setup).castling).toEqual({ K: true, Q: false, k: false, q: false })
  })

  it('lets the engine castle only when allowed', () => {
    const open = toChess(setupFrom('4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1'))
    const closed = toChess(setupFrom('4k3/8/8/8/8/8/8/R3K2R w - - 0 1'))
    if (!('chess' in open) || !('chess' in closed)) throw new Error('expected both to load')
    expect(open.chess.moves()).toEqual(expect.arrayContaining(['O-O', 'O-O-O']))
    expect(closed.chess.moves()).not.toContain('O-O')
    expect(closed.chess.moves()).not.toContain('O-O-O')
  })

  it('does not castle through check', () => {
    // A black rook on f8 covers f1.
    const loaded = toChess(setupFrom('4kr2/8/8/8/8/8/8/R3K2R w KQ - 0 1'))
    if (!('chess' in loaded)) throw new Error('expected the position to load')
    expect(loaded.chess.moves()).not.toContain('O-O')
    expect(loaded.chess.moves()).toContain('O-O-O')
  })
})

describe('en passant', () => {
  const base = '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1'

  it('accepts the square behind a pawn that just moved two squares', () => {
    expect(validate(setupFrom(base))).toEqual([])
    const loaded = toChess(setupFrom(base))
    if (!('chess' in loaded)) throw new Error('expected the position to load')
    expect(loaded.chess.moves()).toContain('exd6')
  })

  it('does not capture en passant without the square', () => {
    const loaded = toChess(setupFrom('4k3/8/8/3pP3/8/8/8/4K3 w - - 0 1'))
    if (!('chess' in loaded)) throw new Error('expected the position to load')
    expect(loaded.chess.moves()).not.toContain('exd6')
  })

  it.each([
    ['4k3/8/8/3pP3/8/8/8/4K3 w - d3 0 1', /must be on row 6/],
    ['4k3/8/8/4P3/8/8/8/4K3 w - d6 0 1', /needs a black pawn on d5/],
    ['4k3/3n4/8/3pP3/8/8/8/4K3 w - d6 0 1', /d6 and d7 must be empty/],
    ['4k3/8/3n4/3pP3/8/8/8/4K3 w - d6 0 1', /d6 and d7 must be empty/],
  ])('rejects %s', (fen, reason) => {
    expect(validate(setupFrom(fen))[0]).toMatch(reason)
  })

  it('works for Black as well', () => {
    const fen = '4k3/8/8/8/3pP3/8/8/4K3 b - e3 0 1'
    expect(validate(setupFrom(fen))).toEqual([])
    const loaded = toChess(setupFrom(fen))
    if (!('chess' in loaded)) throw new Error('expected the position to load')
    expect(loaded.chess.moves()).toContain('dxe3')
  })

  it('offers only squares where a capture is possible', () => {
    expect(enPassantChoices(setupFrom('4k3/8/8/3pP3/8/8/8/4K3 w - - 0 1'))).toEqual(['d6'])
    expect(enPassantChoices(setupFrom('4k3/8/8/3p4/8/8/8/4K3 w - - 0 1'))).toEqual([])
  })

  it('is dropped by tidy when it no longer fits', () => {
    expect(tidy(setupFrom('4k3/8/8/4P3/8/8/8/4K3 w - d6 0 1')).enPassant).toBeNull()
    expect(tidy(setupFrom(base)).enPassant).toBe('d6')
  })
})

describe('the end of a game', () => {
  const load = (fen: string) => {
    const loaded = toChess(setupFrom(fen))
    if (!('chess' in loaded)) throw new Error(loaded.problems.join(' '))
    return loaded.chess
  }
  it('names checkmate and stalemate', () => {
    expect(endOfGame(load('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1'))).toMatch(/Stalemate/)
    expect(endOfGame(load('R5k1/5ppp/8/8/8/8/8/6K1 b - - 0 1'))).toMatch(/Checkmate: Black.*White wins/)
    expect(endOfGame(load('4k3/8/8/8/8/8/8/4K3 w - - 0 1'))).toMatch(/enough pieces/)
    expect(endOfGame(load(START_FEN))).toBeNull()
  })
})

describe('playing from a custom start', () => {
  it('replays moves from the given position', () => {
    const start = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1'
    expect(replay(['e2e4', 'e8d8'], start).fen()).toBe('3k4/8/8/8/4P3/8/8/4K3 w - - 1 2')
  })
})

describe('PGN', () => {
  it('reads moves from the usual position', () => {
    const loaded = parsePgn('1. e4 e5 2. Nf3 Nc6 *')
    expect(loaded).toEqual({ start: START_FEN, moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6'] })
  })

  it('reads a game that starts from a FEN', () => {
    const fen = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1'
    const loaded = parsePgn(`[SetUp "1"]\n[FEN "${fen}"]\n\n1. e4 Kd8 *`)
    expect(loaded).toEqual({ start: fen, moves: ['e2e4', 'e8d8'] })
  })

  it('explains what is wrong', () => {
    expect(parsePgn('')).toEqual({ error: 'Paste a PGN first.' })
    const bad = parsePgn('1. e5 e6')
    expect('error' in bad && bad.error).toMatch(/could not be read/)
  })
})
