import { Chess } from 'chess.js'
import { describe, expect, it, vi } from 'vitest'
import { settleLine } from '../analysis/extend'
import type { PositionEval, Quality } from '../analysis/grade'
import { explainComparison } from '../explain/compareText'
import { stripTags } from '../explain/notation'
import { MATE_SCORE } from '../engine/uciParse'
import { replay } from '../game/rules'
import { compareMoves, type Comparison } from './compare'
import { settle } from './settle'

// Evaluations are written by hand, or copied from the engine, so the tests do not depend on it.
const position = (score: number, line: string): PositionEval => {
  const pv = line ? line.split(' ') : []
  return { score, best: pv[0] ?? null, pv }
}

/** Moves and lines in standard notation, turned into UCI. */
function uci(sans: string) {
  const chess = new Chess()
  return sans.split(' ').map((san) => chess.move(san).lan)
}

/** Compares the last of `game` with `best`. Scores are the opponent's, after each move. */
function compare(game: string, mine: [number, string], best: string, theirs: [number, string]) {
  const moves = uci(game)
  const index = moves.length - 1
  const before = game.split(' ').slice(0, -1)
  const line = (first: string, rest: string) =>
    uci([...before, first, ...(rest ? rest.split(' ') : [])].join(' ')).slice(index)
  const played = line(game.split(' ')[index], mine[1])
  const preferred = line(best, theirs[1])
  return compareMoves(
    moves,
    index,
    preferred[0],
    position(mine[0], played.slice(1).join(' ')),
    position(theirs[0], preferred.slice(1).join(' ')),
  )
}

/** The comparison as it reads on screen. `mine` says whether the user is the one who moved (White here). */
function words(comparison: Comparison, mine = true, quality?: Quality) {
  const text = explainComparison(comparison, { style: 'plain', viewer: mine ? 'w' : undefined }, quality)
  return {
    ...text,
    better: stripTags(text.better),
    reason: stripTags(text.reason),
    key: text.key.map(stripTags),
    details: text.details.map(stripTags),
    /** What is shown before "Show details" is opened. */
    shown: [text.verdict, text.better, text.reason, text.tip].map(stripTags),
  }
}

const all = (result: Comparison) => [...result.key, ...result.differences]
const kinds = (result: Comparison) => all(result).map((d) => d.kind)

// A saved game, move 12: rook to e1 was tried and taken back; the computer preferred b3.
// The evaluations and lines are Stockfish's at depth 15.
describe('move 12 of the saved game: Re1 vs b3', () => {
  const game = (
    'e2e4 c7c6 c2c3 e7e6 g1f3 c6c5 f1c4 d7d5 e4d5 e6d5 c4b5 b8c6 a2a4 c5c4 e1g1 f8c5 d2d4 c5d6 ' +
    'f3g5 g8e7 b1a3 c8f5 f1e1'
  ).split(' ')
  const after = position(136, 'a7a6 b5c6 b7c6 b2b3 c4b3 d1b3 h7h6 g5f3 e8g8 b3d1 e7g6 a3c2 f5e4 c1a3')
  const afterBest = position(
    64,
    'c4b3 b5d3 f5d3 d1d3 h7h6 g5f3 e8g8 f3d2 c6a5 a1b1 a8c8 d2b3 a5c4 a3b5 d6b8 d3h3 b7b6 b3d2 f8e8 d2c4',
  )
  const result = compareMoves(game, 22, 'b2b3', after, afterBest)
  const text = words(result)

  it('follows both lines past 8 moves, until the pawn has been won back', () => {
    expect(result.settled).toEqual({ mine: true, best: true })
    expect(result.best.san.slice(0, 13).at(-1)).toBe('Nxb3')
    expect(result.best.san.length).toBeGreaterThanOrEqual(13)
    expect(result.mine.san.length).toBeGreaterThan(8)
    expect(kinds(result)).not.toContain('material')
  })

  it('shows four short lines, naming only the better move', () => {
    expect(words(result, true, 'inaccuracy').shown).toEqual([
      'Small mistake.',
      'Better: pawn to b3 (green arrow).',
      'Your bishop on b5 gets trapped.',
      'Tip: leave your pieces a way back.',
    ])
    expect(text.unsure).toBe(false)
  })

  it('keeps the winning chances in the details', () => {
    expect(result.chances.best).toBeGreaterThan(result.chances.mine)
    expect(text.chances).toBe('Your winning chances: the better move 44%, your move 38%.')
  })

  it('says what happens after each threat in short sentences', () => {
    expect(text.key).toEqual([
      'After your move: pawn to a6. Then your bishop on b5 is attacked. It has no safe square. Bishop captures ' +
        'the knight on c6, check. No material is lost.',
      "The better move attacks your opponent's pawn on c4. Pawn captures the pawn on b3. Later, knight captures " +
        'the pawn on b3. No material is lost.',
    ])
  })

  it('never reports the pawn that is only gone in the middle of the captures', () => {
    const told = [...text.shown, text.downside ?? '', ...text.key, ...text.details].join(' ')
    expect(told).not.toMatch(/pawn (up|down)|for a while|comes back/)
  })

  it('never repeats a full name of either move, or counts in points', () => {
    const told = [...text.shown, ...text.key, ...text.details].join(' ')
    expect(told.match(/pawn to b3|rook to e1/gi)).toEqual(['pawn to b3'])
    expect(told).not.toMatch(/\bpoints?\b/)
  })
})

// The user's exported game against ~1200. Lines and scores are Stockfish's at depth 15.
const EXPORTED = (
  'e2e4 b7b6 b1c3 c7c5 f1c4 a7a6 g1f3 b8c6 d2d4 c8b7 d4d5 c6b4 e1g1 b6b5 c4e2 f7f5 e4f5 g8f6 c1g5 b4d5 c3d5 ' +
  'f6e4 d1d3 e4g5 f3g5 e7e6 f5e6 h8g8 d3h7 d8g5 h7g8 e8c8 a1d1 f8d6 f2f4 g5d5 d1d5 d6f4 e6d7 c8c7 d5c5 c7d6 ' +
  'g8d8 f4e3 f1f2 e3c5 d8f8 d6d7 e2g4'
).split(' ')

describe('move 12 of the exported game: Qd3 vs Re1', () => {
  const result = compareMoves(
    EXPORTED.slice(0, 23),
    22,
    'f1e1',
    position(-773, 'e7e6 d3e4 b7d5 e4h4 f8e7 a1d1 e7g5 f3g5 h7h6 h4h5 g7g6 h5g6 e8f8'),
    position(-860, 'd8a5 g5f4 e8c8 a2a4 b5b4 e2d3 b7d5 e1e4'),
  )

  it('calls it a fine move', () => {
    expect(words(result, true, 'good').shown).toEqual([
      'Fine move. Both choices are about equal.',
      'Also good: rook to e1 (green arrow).',
      'Nothing here is a real mistake.',
      'Tip: either plan is worth learning.',
    ])
  })
})

describe('move 25 of the exported game: Bg4+ vs Qxc5', () => {
  const result = compareMoves(
    EXPORTED,
    48,
    'f8c5',
    position(
      -1484,
      'd7c6 f8g7 c6b6 g1f1 c5f2 f1f2 a6a5 h2h4 b7g2 f2g2 b5b4 g7f6 b6a7 f6d4 a7b7 d4e4 b7b6 e4d4 b6b7 g2f2 ' +
        'b4b3 d4d5 b7c7 d5b3 a5a4 b3f7 c7b6 f7f6 b6c7 f6e5 c7c6 e5e4 c6c7',
    ),
    position(-(MATE_SCORE - 4), 'b7d5 c5d5 d7c7 d5c5 c7b7 f2f7 b7b8 c5f8'),
  )
  const text = words(result, true, 'good')

  it('says first that the user is still clearly winning', () => {
    expect(text.shown).toEqual([
      'You are still clearly winning. Good, but there was better.',
      'Better: queen captures the bishop on c5 (green arrow).',
      'The better move forces checkmate in 5.',
      'Tip: look at every check you can give.',
    ])
  })

  it('does not say a king move attacks pieces that were attacked before it', () => {
    expect([...text.key, ...text.details].join(' ')).not.toMatch(/queen on f8|rook on f2/)
  })
})

describe('1. e4 b6 2. Nf3 vs 2. d4', () => {
  // Lines and scores as Stockfish gave them at depth 15.
  const result = compare(
    'e4 b6 Nf3',
    [-51, 'Bb7 Nc3 Nf6 e5 Nd5 Nxd5 Bxd5 Be2 c5 d4'],
    'd4',
    [-82, 'Bb7 Bd3 e6 Qe2 d5 exd5 Qxd5 Nf3'],
  )

  it('calls it a minor preference with no mistake to explain', () => {
    expect(result.minor).toBe(true)
    expect(result.reason).toBeNull()
    expect(result.key).toEqual([])
    expect(result.downside).toBeNull()
    const text = words(result)
    expect(text.unsure).toBe(false)
    expect(text.shown).toEqual([
      'Fine move. Both choices are about equal.',
      'Also good: pawn to d4 (green arrow).',
      'Nothing here is a real mistake.',
      'Tip: either plan is worth learning.',
    ])
  })

  it('speaks of White in engine games', () => {
    const watched = words(result, false)
    expect(watched.chances).toContain("White's winning chances")
    expect([...watched.shown, ...watched.details].join(' ')).not.toMatch(/\byou/i)
  })
})

describe('compareMoves', () => {
  it('says in words who is down what', () => {
    const result = compare('e4 e5 Qh5 Nc6 Qxe5+', [900, 'Nxe5 d3 d6 Be2 Nf6 Nc3 Be7 Be3 O-O'], 'Bc4', [0, 'g6 Qf3 Nf6 d3 d6 Nc3 Be7 h3 O-O'])
    expect(result.reason).toMatchObject({ kind: 'material', mine: -8, best: 0 })
    expect(words(result).reason).toBe('Your move loses a queen for one pawn.')
  })

  it('gives no material reason when the line stops too soon to be sure', () => {
    const result = compare('e4 e5 Qh5 Nc6 Qxe5+', [900, 'Nxe5'], 'Bc4', [0, 'g6'])
    expect(result.settled.mine).toBe(false)
    expect(result.reason?.kind).not.toBe('material')
    expect(all(result).map((d) => d.kind)).not.toContain('material')
    expect(words(result).scope).toContain('Material is not compared')
  })

  it('says the reason is deeper when the material favors the move played', () => {
    const result = compare('e4 e5 Bc4', [-40, 'Nf6 d3 d6 Nf3 Be7 Nc3 O-O O-O'], 'Qh5', [-200, 'Nc6 Qxe5+ Nxe5 d3 d6 Nc3 Nf6 Be3 Be7'])
    expect(result).toMatchObject({ better: true, reason: null, downside: null, key: [] })
    const text = words(result)
    expect(text.unsure).toBe(true)
    expect(text.reason).toBe('The reason is deeper than this app can detect.')
    expect(text.details).toEqual([])
  })

  it('says first that the user is still clearly winning', () => {
    const result = compare('e4 e5 a3', [-400, 'Nc6 d3'], 'Nf3', [-700, 'Nc6 d3'])
    expect(words(result, true, 'mistake').verdict).toBe('You are still clearly winning. Good, but there was better.')
    expect(words(result, false, 'mistake').verdict).toBe('White is still clearly winning. Good, but there was better.')
  })

  it('gives no reason when the move played did not score lower', () => {
    const result = compare('e4 e5 Qh5 Nc6 Qxe5+', [-300, 'Nxe5 d3 d6 Nf3 Nf6 Nc3 Be7'], 'Bc4', [100, 'g6 Qf3 Nf6 d3 d6 Nc3 Be7'])
    expect(result.reason).toBeNull()
    expect(words(result).verdict).toBe('Fine move. It did just as well.')
    expect(words(result).better).toContain("Computer's choice:")
  })

  it('reports a piece the reply threatens in one line only', () => {
    const result = compare('e4 e5 a3', [0, 'Nc6 d3 d6'], 'Nf3', [-40, 'd5 Nc3'])
    expect(all(result)).toContainEqual(
      expect.objectContaining({ kind: 'threatened', line: 'best', reply: 'd5', pieces: [{ square: 'e4', type: 'p' }] }),
    )
  })

  it('says when the move itself leaves a piece to be taken, and that it is lost', () => {
    const result = compare('e4 e5 Nf3 Nc6 Bc4 d6 Bxf7+', [200, 'Kxf7 d3 Nf6 O-O Be7 Nc3 Re8 Be3'], 'd3', [-30, 'Nf6 O-O Be7 c3 O-O Re1 a6 h3'])
    const exposed = all(result).find((d) => d.kind === 'exposed')
    expect(exposed).toMatchObject({ line: 'mine', pieces: [{ square: 'f7', type: 'b' }], outcome: { lost: true } })
    expect(words(result).reason).toMatch(/loses a bishop/)
  })

  it('reports castling and pieces still at home', () => {
    const result = compare('e4 e5 Nf3 Nc6 Bc4 Bc5 Kf1', [60, 'Nf6 d3'], 'O-O', [-20, 'Nf6 d3'])
    expect(all(result)).toContainEqual({ kind: 'castling', mine: 'lost', best: 'castled' })
  })

  it('reports a pawn left isolated', () => {
    const result = compare('d4 Nf6 Nc3 d5 Bg5 c5 Bxf6 gxf6', [-120, 'e3 Nc6'], 'exf6', [0, 'e3 Nc6'])
    const pawns = all(result).filter((d) => d.kind === 'pawns' && d.weakness === 'isolated')
    expect(pawns).toMatchObject([{ owner: 'b', mine: ['h7'], best: [] }])
  })

  it('makes a forced mate the main reason', () => {
    const result = compare('f3 e5 g4', [MATE_SCORE - 1, 'Qh4#'], 'd4', [100, 'exd4'])
    expect(result.minor).toBe(false)
    expect(result.reason).toEqual({ kind: 'mate', mine: -1, best: null })
    expect(words(result).reason).toBe('Your move allows checkmate in 1.')
  })

  it('does not invent a reason when the gap is large and nothing shows', () => {
    // The same moves in another order reach the same position.
    const result = compare('Nf3', [200, 'Nf6 Nc3'], 'Nc3', [-35, 'Nf6 Nf3'])
    const text = words(result)
    expect(all(result)).toEqual([])
    expect(text.reason).toBe('The reason is deeper than this app can detect.')
    expect(text.unsure).toBe(true)
  })

  it('is not a minor preference once the gap reaches 5 points', () => {
    expect(compare('a3', [0, 'e5'], 'e4', [-40, 'e5']).minor).toBe(true)
    expect(compare('a3', [10, 'e5'], 'e4', [-60, 'e5']).minor).toBe(false)
  })
})

describe('settle', () => {
  it('does not count material as gone when it is won back at the very end of a line', () => {
    // Stockfish in the browser: after 12. b3 the pawn only comes back with the last captures.
    const game = (
      'e2e4 c7c6 c2c3 e7e6 g1f3 c6c5 f1c4 d7d5 e4d5 e6d5 c4b5 b8c6 a2a4 c5c4 e1g1 f8c5 d2d4 c5d6 ' +
      'f3g5 g8e7 b1a3 c8f5'
    ).split(' ')
    const line = 'b2b3 c4b3 b5d3 f5d3 d1d3 h7h6 g5f3 e8g8 a1b1 c6a5 f3d2 a8c8 f1e1 f8e8 d2b3 a5b3 b1b3'.split(' ')
    expect(settle(replay(game), line).settled).toBe(false)
  })

  const after = (sans: string) => settle(new Chess(), uci(sans))

  it('waits for the captures to end and the attacked queen to move', () => {
    expect(after('e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6 Nf3 c6 Bc4 Bf5')).toEqual({ plies: 6, settled: true })
  })

  it('says when the line runs out first', () => {
    expect(after('e4 d5 exd5')).toEqual({ plies: 3, settled: false })
  })

  it('searches on when the expected line is too short', async () => {
    const moves = uci('e4 d5 exd5')
    const search = vi.fn(async () => ({
      bestMove: 'b1c3',
      candidates: [{ multipv: 1, depth: 15, score: 0, move: 'b1c3', pv: 'b1c3 d5a5 d2d4 g8f6 g1f3 c7c6 f1c4 c8f5'.split(' ') }],
    }))
    // After 1. e4 d5 2. exd5 only the recapture is known.
    const found = await settleLine({ search }, moves, position(0, 'd8d5'))
    expect(search).toHaveBeenCalledTimes(1)
    expect(found.pv.join(' ')).toBe('d8d5 b1c3 d5a5 d2d4 g8f6 g1f3 c7c6 f1c4 c8f5')
    expect(settle(replay(moves.slice(0, 2)), [moves[2], ...found.pv]).settled).toBe(true)
  })
})
