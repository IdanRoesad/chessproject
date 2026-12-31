import { Chess, type Square } from 'chess.js'

export type PlayerColor = 'w' | 'b'
export type Promotion = 'q' | 'r' | 'b' | 'n'

/** Rebuilds a game from its moves (from `start`, a FEN, if it did not begin in the usual position), keeping the history that repetition rules need. */
export function replay(uciMoves: string[], start?: string): Chess {
  const chess = new Chess(start)
  for (const move of uciMoves) chess.move(fromUci(move))
  return chess
}

export function fromUci(move: string) {
  return {
    from: move.slice(0, 2),
    to: move.slice(2, 4),
    promotion: move.slice(4) || undefined,
  }
}

/** Converts a line of UCI moves, played from `chess`, to standard notation. */
export function lineToSan(chess: Chess, uciMoves: string[]): string[] {
  const copy = new Chess(chess.fen())
  return uciMoves.map((move) => copy.move(fromUci(move)).san)
}

/** Label for the move at `index`, e.g. "3." for White and "3…" for Black. */
export const moveLabel = (index: number) => `${Math.floor(index / 2) + 1}${index % 2 === 0 ? '.' : '…'}`

/** Index of the last move made by `color`, or -1 if it has not moved. */
export function lastMoveBy(uciMoves: string[], color: PlayerColor): number {
  const parity = color === 'w' ? 0 : 1
  const last = uciMoves.length - 1
  return last >= 0 && last % 2 !== parity ? last - 1 : last
}

export function legalUciMoves(chess: Chess): string[] {
  return chess.moves({ verbose: true }).map((m) => m.lan)
}

export function legalTargets(chess: Chess, from: string): string[] {
  return chess.moves({ square: from as Square, verbose: true }).map((m) => m.to)
}

export function needsPromotion(chess: Chess, from: string, to: string): boolean {
  return chess
    .moves({ square: from as Square, verbose: true })
    .some((m) => m.to === to && m.promotion !== undefined)
}

/** Returns a description of the result, or null while the game is still running. */
export function gameResult(chess: Chess): string | null {
  if (chess.isCheckmate()) return `Checkmate. ${chess.turn() === 'w' ? 'Black' : 'White'} wins.`
  if (chess.isStalemate()) return 'Draw: no legal move, and the king is not attacked (stalemate).'
  if (chess.isInsufficientMaterial()) return 'Draw: not enough material to checkmate.'
  if (chess.isThreefoldRepetition()) return 'Draw: the same position happened three times.'
  if (chess.isDrawByFiftyMoves()) return 'Draw: 50 moves each without a capture or a pawn move.'
  return null
}
