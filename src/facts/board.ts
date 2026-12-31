import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js'
import { fromUci } from '../game/rules'

/** Point values. The king's is only for comparisons: it counts as the most valuable piece. */
export const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 }

export const other = (color: Color): Color => (color === 'w' ? 'b' : 'w')

export interface Placed {
  square: Square
  type: PieceSymbol
}

export function pieces(chess: Chess, color: Color): Placed[] {
  return chess
    .board()
    .flat()
    .filter((p) => p !== null && p.color === color)
    .map((p) => ({ square: p!.square, type: p!.type }))
}

/** The same position with `color` to move, or null if passing the turn would be illegal. */
export function withTurn(chess: Chess, color: Color): Chess | null {
  if (chess.turn() === color) return new Chess(chess.fen())
  if (chess.inCheck()) return null
  const parts = chess.fen().split(' ')
  parts[1] = color
  parts[3] = '-' // An en passant capture is no longer available after a pass.
  return new Chess(parts.join(' '))
}

/**
 * Points the side to move can gain by capturing on `square`, assuming both sides
 * stop exchanging when that suits them. Only legal captures count, so pins are respected.
 */
export function exchangeGain(chess: Chess, square: Square): number {
  if (!chess.isAttacked(square, chess.turn())) return 0
  let best = 0
  for (const move of chess.moves({ verbose: true })) {
    if (move.to !== square || !move.captured) continue
    const promotion = move.promotion ? VALUE[move.promotion] - VALUE.p : 0
    chess.move(move)
    best = Math.max(best, VALUE[move.captured] + promotion - exchangeGain(chess, square))
    chess.undo()
  }
  return best
}

export interface Hanging extends Placed {
  defended: boolean
}

/** Pieces of `color` that the other side could win material from if it moved now. */
export function hangingPieces(chess: Chess, color: Color): Hanging[] {
  const attacker = withTurn(chess, other(color))
  if (!attacker) return []
  return pieces(chess, color)
    .filter((p) => p.type !== 'k' && exchangeGain(attacker, p.square) > 0)
    .map((p) => ({ ...p, defended: chess.attackers(p.square, color).length > 0 }))
    .sort((a, b) => VALUE[b.type] - VALUE[a.type])
}

/** Material of `color` minus the other side's, in points. */
export const balance = (chess: Chess, color: Color) =>
  (['w', 'b'] as const).reduce(
    (total, side) =>
      total +
      pieces(chess, side)
        .filter((p) => p.type !== 'k')
        .reduce((sum, p) => sum + VALUE[p.type], 0) *
        (side === color ? 1 : -1),
    0,
  )

/** Shortest stretch of a line to follow before judging the material. */
const SETTLE_PLIES = 6

/**
 * Net points `color` gains along an engine line. The line is followed until it is
 * quiet; if it stops in the middle of an exchange, the exchange is finished.
 */
export function materialSwing(chess: Chess, line: string[], color: Color) {
  const copy = new Chess(chess.fen())
  const start = balance(copy, color)
  let used = 0
  let unfinished: Square | null = null
  for (const uci of line) {
    const move = copy.move(fromUci(uci))
    used++
    unfinished = move.captured ? move.to : null
    if (used >= SETTLE_PLIES && !move.captured && !copy.inCheck()) break
  }
  let points = balance(copy, color) - start
  if (unfinished) {
    const gain = exchangeGain(copy, unfinished)
    points += copy.turn() === color ? gain : -gain
  }
  return { points, plies: used }
}
