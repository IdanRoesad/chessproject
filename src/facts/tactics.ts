import type { Chess, Square } from 'chess.js'
import { exchangeGain, other, pieces, VALUE, type Placed } from './board'

export type Tactic =
  | { type: 'fork'; by: Placed; targets: Placed[] }
  /** `front` cannot or should not move, because `back` is behind it. */
  | { type: 'pin' | 'skewer'; by: Placed; front: Placed; back: Placed }

const STRAIGHT = [[1, 0], [-1, 0], [0, 1], [0, -1]]
const DIAGONAL = [[1, 1], [1, -1], [-1, 1], [-1, -1]]
const RAYS: Partial<Record<string, number[][]>> = { r: STRAIGHT, b: DIAGONAL, q: [...STRAIGHT, ...DIAGONAL] }

/** The first two pieces met going from `from` in one direction. */
function firstTwo(chess: Chess, from: Square, [dx, dy]: number[]) {
  const found: (Placed & { color: string })[] = []
  let file = from.charCodeAt(0) - 97
  let rank = Number(from[1]) - 1
  while (found.length < 2) {
    file += dx
    rank += dy
    if (file < 0 || file > 7 || rank < 0 || rank > 7) break
    const square = `${String.fromCharCode(97 + file)}${rank + 1}` as Square
    const piece = chess.get(square)
    if (piece) found.push({ square, type: piece.type, color: piece.color })
  }
  return found
}

/**
 * Forks, pins and skewers made by the piece that has just arrived on `square`.
 * `chess` is the position after that move, so the opponent is to move.
 */
export function tacticsFrom(chess: Chess, square: Square): Tactic[] {
  const piece = chess.get(square)
  if (!piece) return []
  // A piece that can simply be won threatens nothing worth reporting.
  if (exchangeGain(chess, square) > 0) return []

  const by: Placed = { square, type: piece.type }
  const enemy = other(piece.color)
  const undefended = (target: Placed) => chess.attackers(target.square, enemy).length === 0
  const tactics: Tactic[] = []

  const targets = pieces(chess, enemy).filter(
    (target) =>
      chess.attackers(target.square, piece.color).includes(square) &&
      (target.type === 'k' ||
        VALUE[target.type] > VALUE[piece.type] ||
        (target.type !== 'p' && undefended(target))),
  )
  if (targets.length >= 2) {
    targets.sort((a, b) => VALUE[b.type] - VALUE[a.type])
    tactics.push({ type: 'fork', by, targets })
  }

  for (const direction of RAYS[piece.type] ?? []) {
    const [front, back] = firstTwo(chess, square, direction)
    if (!back || front.color !== enemy || back.color !== enemy) continue
    const ends = {
      by,
      front: { square: front.square, type: front.type },
      back: { square: back.square, type: back.type },
    }
    const worthWinning = (target: Placed) => VALUE[target.type] > VALUE[piece.type] || undefended(target)
    if (front.type !== 'p' && VALUE[back.type] > VALUE[front.type] && worthWinning(ends.back)) {
      tactics.push({ type: 'pin', ...ends })
    } else if (
      back.type !== 'p' &&
      VALUE[front.type] > VALUE[back.type] &&
      VALUE[front.type] > VALUE[piece.type] &&
      worthWinning(ends.back)
    ) {
      tactics.push({ type: 'skewer', ...ends })
    }
  }
  return tactics
}
