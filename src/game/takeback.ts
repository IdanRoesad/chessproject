import { lastMoveBy, type PlayerColor } from './rules'

/** A line as it stood just before the user took back the move at `from`. */
export interface Takeback {
  from: number
  moves: string[]
}

/** A game against the engine, with what undo and redo need. */
export interface PlayLine {
  moves: string[]
  /** Undone moves that can still be redone, in playing order. */
  ahead: string[]
  /** Every take-back, oldest first. Kept when `ahead` is dropped. */
  takebacks: Takeback[]
}

export const EMPTY_LINE: PlayLine = { moves: [], ahead: [], takebacks: [] }

/** How many moves two lines share from the start. */
export function sharedLength(a: string[], b: string[]): number {
  let i = 0
  while (i < a.length && i < b.length && a[i] === b[i]) i++
  return i
}

export const isStartOf = (line: string[], of: string[]) => sharedLength(line, of) === line.length

export const canUndo = (moves: string[], color: PlayerColor) => lastMoveBy(moves, color) >= 0

/** Removes the user's last move, and the reply to it, so that it is their turn again. */
export function undo(line: PlayLine, color: PlayerColor): PlayLine {
  const from = lastMoveBy(line.moves, color)
  if (from < 0) return line
  // Redoing and undoing again is not a new take-back.
  const known = line.takebacks.some((t) => t.from === from && t.moves.join(' ') === line.moves.join(' '))
  return {
    moves: line.moves.slice(0, from),
    ahead: [...line.moves.slice(from), ...line.ahead],
    takebacks: known ? line.takebacks : [...line.takebacks, { from, moves: line.moves }],
  }
}

/** Puts back the last undone move of the user, and the reply if there was one. */
export function redo(line: PlayLine): PlayLine {
  if (!line.ahead.length) return line
  return { ...line, moves: [...line.moves, ...line.ahead.slice(0, 2)], ahead: line.ahead.slice(2) }
}

/** A new move by the user, after which nothing can be redone. */
export const playMove = (line: PlayLine, move: string): PlayLine => ({
  ...line,
  moves: [...line.moves, move],
  ahead: [],
})

interface Played {
  color: PlayerColor
  moves: string[]
  takebacks?: Takeback[]
}

/**
 * The first move the user tried in every position they faced, taken back or not.
 * Each is the line up to and including that move.
 */
export function firstTries({ color, moves, takebacks = [] }: Played): string[][] {
  const first = new Map<string, string[]>()
  // Oldest first, so the earliest move from a position is the one that is kept.
  for (const line of [...takebacks.map((t) => t.moves), moves]) {
    for (let i = color === 'w' ? 0 : 1; i < line.length; i += 2) {
      const position = line.slice(0, i).join(' ')
      if (!first.has(position)) first.set(position, line.slice(0, i + 1))
    }
  }
  return [...first.values()]
}

/** The user's moves that were taken back and are not in the game now, as lines ending in them. */
export function takenBackLines({ moves, takebacks = [] }: Played): string[][] {
  const found = new Map<string, string[]>()
  for (const takeback of takebacks) {
    const line = takeback.moves.slice(0, takeback.from + 1)
    if (!isStartOf(line, moves)) found.set(line.join(' '), line)
  }
  return [...found.values()]
}
