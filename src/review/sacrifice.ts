import { Chess, type PieceSymbol, type Square } from 'chess.js'
import { balance, exchangeGain, hangingPieces, materialSwing, VALUE } from '../facts/board'
import { fromUci } from '../game/rules'

export interface Offer {
  piece: PieceSymbol
  square: Square
  /** Material the opponent can win, less what the move took. */
  points: number
  /** The opponent's capture that takes it, in UCI form. */
  capture: string
}

/**
 * The material a move puts up for the taking, or null. Only counts the moved piece,
 * or one the move left unprotected: pieces already under threat are not offered by it.
 */
export function offered(before: Chess, move: string): Offer | null {
  const after = new Chess(before.fen())
  const made = after.move(fromUci(move))
  if (after.isGameOver()) return null
  const taken = (made.captured ? VALUE[made.captured] : 0) + (made.promotion ? VALUE[made.promotion] - VALUE.p : 0)
  const threatened = new Set(hangingPieces(before, made.color).map((p) => p.square))
  // A piece that was already lost where it stood and dies elsewhere is not a sacrifice.
  if (threatened.has(made.from)) return null

  let best: (Offer & { capturedValue: number }) | null = null
  for (const reply of after.moves({ verbose: true })) {
    const { captured, to } = reply
    if (!captured || captured === 'k' || (to !== made.to && threatened.has(to))) continue
    const gain = exchangeGain(after, to)
    const points = gain - taken
    const value = VALUE[captured]
    if (gain <= 0 || points <= 0) continue
    // Name the most valuable piece that can be had.
    if (!best || points > best.points || (points === best.points && value > best.capturedValue)) {
      best = { piece: captured, square: to, points, capture: reply.lan, capturedValue: value }
    }
  }
  if (!best) return null
  const { capturedValue: _, ...offer } = best
  return offer
}

/** Material the mover is down, along the expected line, once the offer is taken. */
export function materialGivenUp(before: Chess, move: string, capture: string, line: string[]): number {
  const color = before.turn()
  const swing = materialSwing(before, [move, capture, ...line], color)
  // With no line to follow (the game ends there), count the board as it stands.
  if (!line.length) {
    const end = new Chess(before.fen())
    end.move(fromUci(move))
    end.move(fromUci(capture))
    return balance(before, color) - balance(end, color)
  }
  return -swing.points
}
