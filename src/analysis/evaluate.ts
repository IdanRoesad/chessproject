import type { UciEngine } from '../engine/uciEngine'
import { MATE_SCORE } from '../engine/uciParse'
import { gameResult, replay } from '../game/rules'
import type { PositionEval } from './grade'

export const ANALYSIS_DEPTH = 15

/** Evaluates the position after `moves` at full strength. */
export async function evaluatePosition(
  engine: Pick<UciEngine, 'search'>,
  moves: string[],
  signal?: AbortSignal,
  start?: string,
): Promise<PositionEval> {
  const chess = replay(moves, start)
  // Finished positions are scored by the rules; the engine has no move to offer.
  if (chess.isCheckmate()) return { score: -MATE_SCORE, best: null, pv: [] }
  if (gameResult(chess)) return { score: 0, best: null, pv: [] }

  const found = await engine.search(
    {
      moves,
      start,
      options: { UCI_LimitStrength: false, 'Skill Level': 20, MultiPV: 1 },
      go: { depth: ANALYSIS_DEPTH },
    },
    signal,
  )
  const top = found.candidates[0]
  if (!top) throw new Error('The engine returned no evaluation.')
  return { score: top.score, best: found.bestMove, pv: top.move === found.bestMove ? top.pv : [found.bestMove] }
}
