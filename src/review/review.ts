import type { PositionEval } from '../analysis/grade'
import type { SavedGame } from '../game/record'
import type { PlayerColor } from '../game/rules'
import { START_FEN } from '../setup/position'
import type { ImportedGame } from './pgnImport'

export interface ReviewPosition extends PositionEval {
  /** The next best move, or null when there is no other. Score is for the side to move. */
  second: { move: string; score: number } | null
}

/** Engine results for a game at one depth. */
export interface ReviewRun {
  depth: number
  /** One per position, from the start. */
  positions: ReviewPosition[]
  /** For each move that offered material: the position after the opponent takes it. By move index. */
  accepted: Record<number, PositionEval>
}

export type Side = PlayerColor | 'both'

export interface Review extends ImportedGame {
  id: string
  /** When it was imported. */
  createdAt: number
  side: Side
  includeInHabits: boolean
  /** The last finished analysis. */
  done: ReviewRun | null
  /** An analysis stopped early. It does not replace `done`. */
  partial: ReviewRun | null
}

export const newReview = (game: ImportedGame, side: Side): Review => ({
  ...game,
  id: crypto.randomUUID(),
  createdAt: Date.now(),
  side,
  includeInHabits: false,
  done: null,
  partial: null,
})

export const sameGame = (a: ImportedGame, b: ImportedGame) =>
  a.start === b.start &&
  a.moves.join(' ') === b.moves.join(' ') &&
  a.headers.white === b.headers.white &&
  a.headers.black === b.headers.black &&
  a.headers.date === b.headers.date

/** Why a review cannot be counted as a habit game, or null if it can. */
export function habitsBlocker(review: Review): string | null {
  if (review.side === 'both') return 'Choose White or Black as your side first.'
  if (review.start !== START_FEN) return 'Only games that start from the normal position can be counted.'
  if (!review.done) return 'Finish the analysis first.'
  return null
}

/** The review as the habit analyzer reads a game, or null if it is not to be counted. */
export function habitGame(review: Review): SavedGame | null {
  if (!review.includeInHabits || habitsBlocker(review) || review.side === 'both') return null
  const { white, black, date, result } = review.headers
  const played = Date.parse(date.replaceAll('.', '-'))
  return {
    id: review.id,
    createdAt: Number.isNaN(played) ? review.createdAt : played,
    color: review.side,
    rating: 0,
    moves: review.moves,
    resigned: false,
    imported: { opponent: (review.side === 'w' ? black : white) || 'an unknown opponent', result: result || '*' },
  }
}
