import type { SearchRequest, SearchResult } from './uciEngine'

/** UCI_Elo limits reported by Stockfish 19. */
export const UCI_ELO_MIN = 1320
export const UCI_ELO_MAX = 3190
export const RATING_MIN = 400
export const RATING_DEFAULT = 1200

const MOVE_TIME_MS = 800

export interface WeakSettings {
  depth: number
  multiPv: number
  /** Centipawn spread: higher means worse candidates are picked more often. */
  temperature: number
  /** Chance of ignoring the engine and playing any legal move. */
  randomMoveChance: number
}

export const isApproximate = (rating: number) => rating < UCI_ELO_MIN

export const ratingLabel = (rating: number) =>
  isApproximate(rating) ? `~${rating} (approximate)` : String(rating)

/**
 * Settings for ratings below Stockfish's UCI_Elo floor. These are hand-picked and
 * not calibrated against rated players.
 */
export function weakSettings(rating: number): WeakSettings {
  const clamped = Math.min(Math.max(rating, RATING_MIN), UCI_ELO_MIN)
  const t = (clamped - RATING_MIN) / (UCI_ELO_MIN - RATING_MIN)
  const mix = (low: number, high: number) => low + (high - low) * t
  return {
    depth: Math.round(mix(1, 6)),
    multiPv: 8,
    temperature: mix(300, 60),
    randomMoveChance: mix(0.3, 0.02),
  }
}

export function opponentSearch(rating: number, moves: string[]): SearchRequest {
  if (isApproximate(rating)) {
    const { depth, multiPv } = weakSettings(rating)
    return {
      moves,
      options: { UCI_LimitStrength: false, 'Skill Level': 20, MultiPV: multiPv },
      go: { depth },
    }
  }
  return {
    moves,
    options: {
      UCI_LimitStrength: true,
      UCI_Elo: Math.min(Math.round(rating), UCI_ELO_MAX),
      MultiPV: 1,
    },
    go: { movetime: MOVE_TIME_MS },
  }
}

/** Chooses the opponent's move from a search made with `opponentSearch`. */
export function chooseOpponentMove(
  rating: number,
  result: SearchResult,
  legalMoves: string[],
  random: () => number = Math.random,
): string {
  if (!isApproximate(rating)) return result.bestMove

  const { temperature, randomMoveChance } = weakSettings(rating)
  if (random() < randomMoveChance) return legalMoves[Math.floor(random() * legalMoves.length)]

  const { candidates } = result
  if (candidates.length === 0) return result.bestMove
  const best = Math.max(...candidates.map((c) => c.score))
  const weights = candidates.map((c) => Math.exp((c.score - best) / temperature))
  let ticket = random() * weights.reduce((sum, w) => sum + w, 0)
  for (let i = 0; i < candidates.length; i++) {
    ticket -= weights[i]
    if (ticket <= 0) return candidates[i].move
  }
  return candidates[candidates.length - 1].move
}
