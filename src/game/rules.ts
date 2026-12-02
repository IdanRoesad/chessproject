import { Chess, type Square } from 'chess.js'

export type PlayerColor = 'w' | 'b'
export type Promotion = 'q' | 'r' | 'b' | 'n'

/** Rebuilds a game from its moves, keeping the history that repetition rules need. */
export function replay(uciMoves: string[]): Chess {
  const chess = new Chess()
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
  if (chess.isStalemate()) return 'Draw by stalemate.'
  if (chess.isInsufficientMaterial()) return 'Draw: not enough material to checkmate.'
  if (chess.isThreefoldRepetition()) return 'Draw by threefold repetition.'
  if (chess.isDrawByFiftyMoves()) return 'Draw by the fifty-move rule.'
  return null
}
