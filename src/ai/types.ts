import type { Quality } from '../analysis/grade'

/**
 * What the app sends to be reworded: only things Stockfish judged or code
 * detected. No board position is sent, so there is nothing for the AI to evaluate.
 */
export interface ExplainRequest {
  /** How moves are written below, and are to be written in the answer. */
  style: 'plain' | 'chess'
  side: 'White' | 'Black'
  /** Whether the user made this move. */
  mine: boolean
  moveNumber: number
  played: string
  quality: Quality
  summary: string
  reasons: string[]
  notes: string[]
  objective: string | null
  bestLine: string[]
  replyLine: string[]
}

/** Two lines and what code found to differ between them. Again, no board is sent. */
export interface CompareRequest {
  style: 'plain' | 'chess'
  side: 'White' | 'Black'
  /** Whether the user made the move. */
  mine: boolean
  moveNumber: number
  played: string
  best: string
  playedLine: string[]
  bestLine: string[]
  verdict: string
  /** The one main reason found, or that none was. */
  reason: string
  downside: string | null
  differences: string[]
}

/** Counts of patterns that code found in the user's games, for the AI to summarize. */
export interface HabitRequest {
  style: 'plain' | 'chess'
  scope: 'game' | 'all'
  /** Set when the counts are of first tries, some of which were taken back. */
  firstTries?: boolean
  games: number
  openingMoves: number
  openingWeakMoves: number
  laterMoves: number
  laterWeakMoves: number
  /** Weak moves with no detected cause. */
  unexplained: number
  patterns: {
    title: string
    /** A contrast with the engine's move, not shown to be the cause. */
    tentative: boolean
    count: number
    games: number
    examples: string[]
  }[]
}

/** `ai` names the provider and model that answered, as `provider:model`. */
export type ExplainResponse = { text: string; ai?: string } | { error: string }
