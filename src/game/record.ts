import type { Chess } from 'chess.js'
import { ratingLabel } from '../engine/levels'
import { gameResult, replay, type PlayerColor } from './rules'
import type { Takeback } from './takeback'

/** A game as it is saved. Position and result are derived from the moves. */
export interface SavedGame {
  id: string
  createdAt: number
  color: PlayerColor
  rating: number
  moves: string[]
  resigned: boolean
  /** What the user took back, kept apart from `moves`. */
  takebacks?: Takeback[]
  /** Set for a game imported for review rather than played here. */
  imported?: { opponent: string; result: string }
}

/** A game is saved once the player has made a move. */
export const isWorthSaving = (color: PlayerColor, moves: string[]) =>
  moves.length > (color === 'w' ? 0 : 1)

export type Outcome = '1-0' | '0-1' | '1/2-1/2' | '*'

export function outcome(game: SavedGame, chess: Chess = replay(game.moves)): Outcome {
  if (game.resigned) return game.color === 'w' ? '0-1' : '1-0'
  if (chess.isCheckmate()) return chess.turn() === 'w' ? '0-1' : '1-0'
  return gameResult(chess) ? '1/2-1/2' : '*'
}

export function outcomeText(game: SavedGame): string {
  // An imported game can end without the moves showing it, as by resignation or on time.
  const result = game.imported ? (game.imported.result as Outcome) : outcome(game)
  if (result === '*') return 'Unfinished'
  if (result === '1/2-1/2') return 'Draw'
  const won = (result === '1-0') === (game.color === 'w')
  return won ? 'You won' : game.resigned ? 'You resigned' : 'You lost'
}

export function playerNames(game: SavedGame): { white: string; black: string } {
  const engine = `Stockfish ${ratingLabel(game.rating)}`
  return game.color === 'w' ? { white: 'You', black: engine } : { white: engine, black: 'You' }
}
