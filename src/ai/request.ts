import type { MoveFacts } from '../facts/moveFacts'
import { sayMove, stepsText, stripTags, type Step, type Style } from '../explain/notation'
import { NO_REASON, reasonText, type Explanation } from '../explain/templates'
import type { ExplainRequest } from './types'

/**
 * The report to send for the move at `index`, or null when too little was
 * detected: asking then would only invite the AI to make something up.
 */
export function explainRequest(
  facts: MoveFacts,
  explanation: Explanation,
  index: number,
  mine: boolean,
  style: Style = 'plain',
): ExplainRequest | null {
  const { reasons, notes, objective, summary, bestSteps, replySteps } = explanation
  if (reasons.some((r) => r.text === NO_REASON)) return null
  const hasObjective = objective !== null && facts.objective?.kind !== 'none'
  if (!reasons.length && !notes.length && !hasObjective) return null
  const line = (found: Step[]) => (found.length ? [stripTags(stepsText(found, style))] : [])
  return {
    style,
    side: facts.mover === 'w' ? 'White' : 'Black',
    mine,
    moveNumber: Math.floor(index / 2) + 1,
    played: stripTags(sayMove(facts.fen, facts.played, { style })),
    quality: facts.quality,
    summary: stripTags(summary),
    reasons: reasons.map((r) => stripTags(reasonText(r, style))),
    notes: notes.map(stripTags),
    objective: hasObjective ? stripTags(objective) : null,
    bestLine: line(bestSteps),
    replyLine: line(replySteps),
  }
}
