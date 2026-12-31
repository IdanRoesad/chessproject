import { MATE_SCORE } from '../engine/uciParse'
import { REVIEW_SETTINGS } from '../review/settings'

/** Full-strength result for one position. */
export interface PositionEval {
  /** Centipawns from the side to move's point of view. Mates map to about ±100000. */
  score: number
  /** Engine's preferred move in UCI form, or null when the game is over. */
  best: string | null
  /** Expected line starting with `best`. */
  pv: string[]
}

export type Quality = 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder'

export const QUALITIES: Quality[] = ['best', 'good', 'inaccuracy', 'mistake', 'blunder']

export const QUALITY_NAMES: Record<Quality, string> = {
  best: 'Best',
  good: 'Good',
  inaccuracy: 'Inaccuracy',
  mistake: 'Mistake',
  blunder: 'Blunder',
}

export const QUALITY_SYMBOLS: Record<Quality, string> = {
  best: '★',
  good: '✓',
  inaccuracy: '?!',
  mistake: '?',
  blunder: '??',
}

/** Smallest drop in winning chances (percentage points) for each label. */
const THRESHOLDS = REVIEW_SETTINGS.drop

const isMateScore = (score: number) => Math.abs(score) > MATE_SCORE - 1000

/** Estimated winning chance (0 to 100) for the side the score belongs to. */
export function winChance(score: number): number {
  if (isMateScore(score)) return score > 0 ? 100 : 0
  // Logistic fit used by Lichess to turn centipawns into winning chances.
  return 100 / (1 + Math.exp(-0.00368208 * score))
}

/** Winning chance from which a side is clearly winning, even after a weaker move. */
export const CLEARLY_WINNING = 75
export const isStillWinning = (chance: number) => chance >= CLEARLY_WINNING

export interface MoveGrade {
  quality: Quality
  /** Mover's winning chance with the best move, and after the move played. */
  before: number
  after: number
}

/** Grades a move from the evaluations of the positions before and after it. */
export function gradeMove(move: string, before: PositionEval, after: PositionEval): MoveGrade {
  const best = winChance(before.score)
  // `after` is scored for the opponent, who is now to move.
  const played = 100 - winChance(after.score)
  const checkmates = after.best === null && after.score <= -MATE_SCORE
  if (move === before.best || checkmates) {
    // Any gap here is only search noise.
    return { quality: 'best', before: best, after: checkmates ? 100 : best }
  }

  const drop = best - played
  const quality: Quality =
    drop >= THRESHOLDS.blunder
      ? 'blunder'
      : drop >= THRESHOLDS.mistake
        ? 'mistake'
        : drop >= THRESHOLDS.inaccuracy
          ? 'inaccuracy'
          : 'good'
  return { quality, before: best, after: played }
}

/** Grades every move that has both surrounding positions analyzed. */
export function gradeGame(moves: string[], positions: PositionEval[]): MoveGrade[] {
  return moves
    .slice(0, Math.max(0, positions.length - 1))
    .map((move, i) => gradeMove(move, positions[i], positions[i + 1]))
}

/** Formats a score for display from White's point of view, e.g. "+0.45" or "-M3". */
export function formatScore(score: number, sideToMove: 'w' | 'b'): string {
  const white = sideToMove === 'w' ? score : -score
  const sign = white > 0 ? '+' : white < 0 ? '-' : ''
  if (isMateScore(white)) {
    const mateIn = MATE_SCORE - Math.abs(white)
    return mateIn === 0 ? `${sign}Mate` : `${sign}M${mateIn}`
  }
  return `${sign}${(Math.abs(white) / 100).toFixed(2)}`
}
