import { gradeMove } from '../analysis/grade'
import type { UciEngine } from '../engine/uciEngine'
import { MATE_SCORE } from '../engine/uciParse'
import { gameResult, replay } from '../game/rules'
import type { ReviewPosition, ReviewRun } from './review'
import { offered } from './sacrifice'
import { REVIEW_SETTINGS } from './settings'

type Engine = Pick<UciEngine, 'search'>

/** Evaluates the position after `moves` at full strength, with the two best moves. */
export async function reviewPosition(
  engine: Engine,
  moves: string[],
  start: string,
  depth: number,
  signal?: AbortSignal,
): Promise<ReviewPosition> {
  const chess = replay(moves, start)
  if (chess.isCheckmate()) return { score: -MATE_SCORE, best: null, pv: [], second: null }
  if (gameResult(chess)) return { score: 0, best: null, pv: [], second: null }

  const found = await engine.search(
    {
      moves,
      start,
      options: { UCI_LimitStrength: false, 'Skill Level': 20, MultiPV: 2 },
      go: { depth },
    },
    signal,
  )
  const [top, second] = found.candidates
  if (!top) throw new Error('The engine returned no evaluation.')
  return {
    score: top.score,
    best: found.bestMove,
    pv: top.move === found.bestMove ? top.pv : [found.bestMove],
    second: second && second.move !== found.bestMove ? { move: second.move, score: second.score } : null,
  }
}

/**
 * Analyzes every position of a game, carrying on from `from` if it was searched to the same depth.
 * Returns null if stopped. `onProgress` is given each new state, so that it can be kept.
 */
export async function analyzeReview(
  game: { start: string; moves: string[] },
  depth: number,
  from: ReviewRun | null,
  engine: Engine,
  signal: AbortSignal,
  onProgress: (run: ReviewRun) => void | Promise<void>,
): Promise<ReviewRun | null> {
  const { start, moves } = game
  let run: ReviewRun = from?.depth === depth ? from : { depth, positions: [], accepted: {} }
  await onProgress(run)

  while (run.positions.length <= moves.length) {
    if (signal.aborted) return null
    const at = run.positions.length
    let found: ReviewPosition
    const accepted = { ...run.accepted }
    try {
      found = await reviewPosition(engine, moves.slice(0, at), start, depth, signal)
      // A move that offers material needs one more search: what if it is taken?
      if (at > 0) {
        const index = at - 1
        const grade = gradeMove(moves[index], run.positions[index], found)
        if (grade.before - grade.after < REVIEW_SETTINGS.drop.mistake) {
          const offer = offered(replay(moves.slice(0, index), start), moves[index])
          if (offer && offer.points >= Math.min(2, REVIEW_SETTINGS.brilliant.minSacrifice)) {
            const taken = await reviewPosition(engine, [...moves.slice(0, at), offer.capture], start, depth, signal)
            accepted[index] = { score: taken.score, best: taken.best, pv: taken.pv }
          }
        }
      }
    } catch (reason) {
      if (signal.aborted) return null
      throw reason
    }
    if (signal.aborted) return null
    run = { depth, positions: [...run.positions, found], accepted }
    await onProgress(run)
  }
  return run
}
