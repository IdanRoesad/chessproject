import type { UciEngine } from '../engine/uciEngine'
import { MATE_SCORE } from '../engine/uciParse'
import { gameResult, replay } from '../game/rules'

/** Depth of the search on the analysis board, at full strength. */
export const BOARD_DEPTH = 18
export const BOARD_LINES = 3

/** One of the engine's favorite moves. */
export interface BoardLine {
  move: string
  /** Centipawns from the side to move's point of view. */
  score: number
  /** The expected continuation, starting with `move`. */
  pv: string[]
}

export interface BoardAnalysis {
  /** Best first. Empty when the game is over. */
  lines: BoardLine[]
  /** The position's own score, with the side to move's point of view. */
  score: number
  depth: number
}

/** Finds the best few moves of a position at full strength. */
export async function analyzeBoard(
  engine: Pick<UciEngine, 'search'>,
  moves: string[],
  start?: string,
  signal?: AbortSignal,
): Promise<BoardAnalysis> {
  const chess = replay(moves, start)
  // Finished positions are scored by the rules; the engine has no move to offer.
  if (chess.isCheckmate()) return { lines: [], score: -MATE_SCORE, depth: 0 }
  if (gameResult(chess)) return { lines: [], score: 0, depth: 0 }

  const found = await engine.search(
    {
      moves,
      start,
      options: { UCI_LimitStrength: false, 'Skill Level': 20, MultiPV: BOARD_LINES },
      go: { depth: BOARD_DEPTH },
    },
    signal,
  )
  const lines = found.candidates.map(({ move, score, pv }) => ({ move, score, pv }))
  if (!lines.length) throw new Error('The engine returned no evaluation.')
  return { lines, score: lines[0].score, depth: found.candidates[0].depth }
}
