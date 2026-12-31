import { firstTries, isStartOf, sharedLength, takenBackLines, type Takeback } from '../game/takeback'
import type { PlayerColor } from '../game/rules'
import type { PositionEval } from './grade'

/** What is stored about one game's positions. */
export interface Analysis {
  /** Positions along the game as it stands, from the start. */
  positions: PositionEval[]
  /** Positions that left the game through a take-back, by the moves leading to them. */
  tries: Record<string, PositionEval>
}

export const NO_ANALYSIS: Analysis = { positions: [], tries: {} }

export const lineKey = (moves: string[]) => moves.join(' ')

/** The evaluation of the position after `line`, whether or not it is still in the game. */
export function evalAt(analysis: Analysis, moves: string[], line: string[]): PositionEval | undefined {
  const current = isStartOf(line, moves) ? analysis.positions[line.length] : undefined
  return current ?? analysis.tries[lineKey(line)]
}

/**
 * Adjusts stored analysis when a game's moves change. Positions that are no
 * longer in the game are set aside rather than lost.
 */
export function trimAnalysis(analysis: Analysis, oldMoves: string[], newMoves: string[]): Analysis {
  const shared = sharedLength(oldMoves, newMoves)
  // A game that has only grown leaves every position where it was.
  if (shared === oldMoves.length) return analysis
  const tries = { ...analysis.tries }
  for (let i = shared + 1; i < analysis.positions.length; i++) {
    tries[lineKey(oldMoves.slice(0, i))] = analysis.positions[i]
  }
  return { positions: analysis.positions.slice(0, shared + 1), tries }
}

interface Played {
  color: PlayerColor
  moves: string[]
  takebacks?: Takeback[]
}

/** Positions outside the game that are needed to judge first tries and taken-back moves. */
export function missingTries(game: Played, analysis: Analysis): string[][] {
  const missing = new Map<string, string[]>()
  for (const tried of [...firstTries(game), ...takenBackLines(game)]) {
    for (const line of [tried.slice(0, -1), tried]) {
      // The game's own positions are analyzed with the game.
      if (!isStartOf(line, game.moves) && !analysis.tries[lineKey(line)]) missing.set(lineKey(line), line)
    }
  }
  return [...missing.values()]
}
