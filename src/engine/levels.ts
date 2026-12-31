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

export function opponentSearch(rating: number, moves: string[], start?: string): SearchRequest {
  if (isApproximate(rating)) {
    const { depth, multiPv } = weakSettings(rating)
    return {
      moves,
      start,
      options: { UCI_LimitStrength: false, 'Skill Level': 20, MultiPV: multiPv },
      go: { depth },
    }
  }
  return {
    moves,
    start,
    options: {
      UCI_LimitStrength: true,
      UCI_Elo: Math.min(Math.round(rating), UCI_ELO_MAX),
      MultiPV: 1,
    },
    go: { movetime: MOVE_TIME_MS },
  }
}

/** How a player's move was picked: as much as is truly known about why. */
export type Choice =
  /** Stockfish's own pick under UCI_Elo, which gives no reason. */
  | { kind: 'limited' }
  /** Place of the move among the candidates of a shallow search, 1 being its favorite. */
  | { kind: 'ranked'; rank: number; of: number }
  /** Any legal move, with no search behind it. */
  | { kind: 'random' }

export interface Picked {
  move: string
  choice: Choice
}

/** Chooses the opponent's move from a search made with `opponentSearch`. */
export const chooseOpponentMove = (
  rating: number,
  result: SearchResult,
  legalMoves: string[],
  random?: () => number,
): string => pickMove(rating, result, legalMoves, random).move

/** Like `chooseOpponentMove`, also reporting how the move was picked. */
export function pickMove(
  rating: number,
  result: SearchResult,
  legalMoves: string[],
  random: () => number = Math.random,
): Picked {
  if (!isApproximate(rating)) return { move: result.bestMove, choice: { kind: 'limited' } }

  const { temperature, randomMoveChance } = weakSettings(rating)
  if (random() < randomMoveChance) {
    return { move: legalMoves[Math.floor(random() * legalMoves.length)], choice: { kind: 'random' } }
  }

  const { candidates } = result
  if (candidates.length === 0) return { move: result.bestMove, choice: { kind: 'ranked', rank: 1, of: 1 } }
  const ranked = (i: number): Picked => ({
    move: candidates[i].move,
    choice: { kind: 'ranked', rank: i + 1, of: candidates.length },
  })
  const best = Math.max(...candidates.map((c) => c.score))
  const weights = candidates.map((c) => Math.exp((c.score - best) / temperature))
  let ticket = random() * weights.reduce((sum, w) => sum + w, 0)
  for (let i = 0; i < candidates.length; i++) {
    ticket -= weights[i]
    if (ticket <= 0) return ranked(i)
  }
  return ranked(candidates.length - 1)
}
