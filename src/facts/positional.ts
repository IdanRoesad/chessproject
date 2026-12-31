import type { Chess, Color, Move, Square } from 'chess.js'
import { pieces, type Placed } from './board'

/** Moves up to this number count as the opening. */
export const OPENING_MOVES = 15

/** Pieces on the board below which a position no longer counts as an opening, whatever the move number. */
const OPENING_PIECES = 24

/** The opening: early in the game, with most pieces still on the board (also for a position set up by hand). */
export const isOpening = (chess: Chess) =>
  chess.moveNumber() <= OPENING_MOVES && chess.board().flat().filter(Boolean).length >= OPENING_PIECES

export const CENTER: Square[] = ['d4', 'e4', 'd5', 'e5']

const homeRank = (color: Color) => (color === 'w' ? '1' : '8')

/** Knights and bishops still on their starting squares. */
export function undeveloped(chess: Chess, color: Color): Placed[] {
  const home = { b: 'n', c: 'b', f: 'b', g: 'n' } as const
  return Object.entries(home).flatMap(([file, type]) => {
    const square = `${file}${homeRank(color)}` as Square
    const piece = chess.get(square)
    return piece?.color === color && piece.type === type ? [{ square, type }] : []
  })
}

export const developsPiece = (move: Move) =>
  (move.piece === 'n' || move.piece === 'b') &&
  move.from[1] === homeRank(move.color) &&
  move.to[1] !== homeRank(move.color) &&
  'bcfg'.includes(move.from[0])

export const isCastle = (move: Move) => move.isKingsideCastle() || move.isQueensideCastle()

export function canStillCastle(chess: Chess, color: Color): boolean {
  const rights = chess.getCastlingRights(color)
  return rights.k || rights.q
}

/** Counts central squares attacked, plus central squares occupied. */
export function centerControl(chess: Chess, color: Color): number {
  return CENTER.reduce(
    (total, square) =>
      total + Number(chess.attackers(square, color).length > 0) + Number(chess.get(square)?.color === color),
    0,
  )
}

/** True when a pawn leaves its starting square in front of a king that has gone to a wing. */
export function weakensKingShield(chess: Chess, move: Move): boolean {
  if (move.piece !== 'p' || move.from[1] !== (move.color === 'w' ? '2' : '7')) return false
  const king = pieces(chess, move.color).find((p) => p.type === 'k')
  if (!king || king.square[1] !== homeRank(move.color) || !'abcgh'.includes(king.square[0])) return false
  return Math.abs(king.square.charCodeAt(0) - move.from.charCodeAt(0)) <= 1
}

/** Pawns of `color` that no enemy pawn can block or capture on the way to promotion. */
export function passedPawns(chess: Chess, color: Color): Square[] {
  const enemy = pieces(chess, color === 'w' ? 'b' : 'w').filter((p) => p.type === 'p')
  const forward = color === 'w' ? 1 : -1
  return pieces(chess, color)
    .filter((p) => p.type === 'p')
    .filter((pawn) =>
      enemy.every(
        (e) =>
          Math.abs(e.square.charCodeAt(0) - pawn.square.charCodeAt(0)) > 1 ||
          (Number(e.square[1]) - Number(pawn.square[1])) * forward <= 0,
      ),
    )
    .map((p) => p.square)
}
