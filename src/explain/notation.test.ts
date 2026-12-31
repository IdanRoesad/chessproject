import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { toPgn } from '../game/pgn'
import { MATE_SCORE } from '../engine/uciParse'
import {
  chancesText,
  moveWords,
  sayMove,
  segments,
  steps,
  stepsText,
  stripTags,
  tagKnownMoves,
  tagsIn,
} from './notation'

const START = new Chess().fen()
const plain = { style: 'plain' as const }

/** The words for `san` after the moves in `game`. */
function words(game: string, san: string, short = false) {
  const chess = new Chess()
  for (const move of game ? game.split(' ') : []) chess.move(move)
  return moveWords(chess, new Chess(chess.fen()).move(san), short)
}

describe('moves in words', () => {
  it('names the piece and where it goes', () => {
    expect(words('', 'Nf3')).toBe('knight from g1 to f3')
    expect(words('', 'e4', true)).toBe('pawn to e4')
  })

  it('names what is captured, and check', () => {
    expect(words('e4 e5 Bc4 Nc6', 'Bxf7+')).toBe('bishop captures the pawn on f7, check')
    expect(words('f3 e5 g4', 'Qh4#')).toBe('queen from d8 to h4, checkmate')
  })

  it('says which side to castle on', () => {
    expect(words('e4 e5 Nf3 Nc6 Bc4 Bc5', 'O-O')).toBe("castle on the king's side")
    expect(words('d4 d5 Nc3 Nc6 Bf4 Bf5 Qd2 Qd7', 'O-O-O')).toBe("castle on the queen's side")
  })

  it('says where from when two pieces could go there, even when short', () => {
    expect(words('d4 d5 Nf3 Nc6', 'Nbd2', true)).toBe('knight from b1 to d2')
    expect(words('e4 d5 Nc3 Nf6', 'exd5')).toBe('pawn captures the pawn on d5')
  })

  it('covers en passant and promotion', () => {
    expect(words('e4 a6 e5 d5', 'exd6')).toBe('pawn from e5 captures the pawn on d5 and moves to d6')
    expect(words('h4 g5 hxg5 Nf6 g6 Ng8 g7 Nf6', 'gxh8=Q')).toBe('pawn captures the rook on h8, becoming a queen')
  })
})

describe('tagged moves', () => {
  it('reads as plain text, and remembers the squares', () => {
    const said = `Try ${sayMove(START, 'Nf3', plain)}.`
    expect(stripTags(said)).toBe('Try knight from g1 to f3.')
    expect(segments(said)).toEqual(['Try ', { text: 'knight from g1 to f3', squares: 'g1f3', san: 'Nf3' }, '.'])
  })

  it('writes standard notation in chess style', () => {
    expect(stripTags(sayMove(START, 'Nf3', { style: 'chess' }, { capital: true }))).toBe('Nf3')
  })

  it('numbers a line and says who moves', () => {
    const line = steps(START, ['d4', 'd5'], { ...plain, viewer: 'w' })
    expect(stripTags(stepsText(line, 'plain'))).toBe('1. You: pawn to d4. 2. Opponent: pawn to d5.')
    expect(stripTags(stepsText(steps(START, ['d4', 'd5'], plain), 'plain'))).toBe(
      '1. White: pawn to d4. 2. Black: pawn to d5.',
    )
  })

  it('finds the moves in an AI answer, replacing notation in plain style', () => {
    const known = tagsIn([sayMove(START, 'Nf3', plain), sayMove(START, 'e4', plain)])
    const answer = tagKnownMoves('Nf3 was better. Knight from g1 to f3 guards e4.', known, 'plain')
    expect(stripTags(answer)).toBe('Knight from g1 to f3 was better. Knight from g1 to f3 guards e4.')
    expect(tagsIn([answer]).map((m) => m.squares)).toEqual(['g1f3', 'g1f3'])
  })
})

describe('evaluation', () => {
  it('is given as winning chances', () => {
    expect(chancesText(0, 'w')).toBe('Winning chances: White 50%, Black 50%.')
    expect(chancesText(MATE_SCORE - 2, 'b')).toBe('Black can force checkmate in 2.')
  })
})

describe('saved games', () => {
  it('keep standard notation in PGN', () => {
    const pgn = toPgn({ id: 'x', createdAt: 0, color: 'w', rating: 1500, moves: ['g1f3', 'e7e5'], resigned: false })
    expect(pgn).toContain('1. Nf3 e5')
    expect(pgn).not.toMatch(/knight from/i)
  })
})
