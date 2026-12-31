/** The moves tried on the analysis board, with the ones stepped back over kept for going forward again. */
export interface Line {
  /** FEN the moves are played from. */
  start: string
  moves: string[]
  /** Moves after the ones on the board, next first. */
  ahead: string[]
}

export const newLine = (start: string, moves: string[] = [], shown = moves.length): Line => ({
  start,
  moves: moves.slice(0, shown),
  ahead: moves.slice(shown),
})

/** Plays a move. Playing the next move of the line ahead keeps the rest of it. */
export const playMove = (line: Line, move: string): Line => ({
  ...line,
  moves: [...line.moves, move],
  ahead: line.ahead[0] === move ? line.ahead.slice(1) : [],
})

export const back = (line: Line): Line =>
  line.moves.length
    ? { ...line, moves: line.moves.slice(0, -1), ahead: [line.moves[line.moves.length - 1], ...line.ahead] }
    : line

export const forward = (line: Line): Line =>
  line.ahead.length ? { ...line, moves: [...line.moves, line.ahead[0]], ahead: line.ahead.slice(1) } : line

/** Shows the line after `ply` moves of the whole line, past and ahead. */
export function goTo(line: Line, ply: number): Line {
  const all = [...line.moves, ...line.ahead]
  const at = Math.min(Math.max(ply, 0), all.length)
  return { ...line, moves: all.slice(0, at), ahead: all.slice(at) }
}
