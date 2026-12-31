import type { HabitRequest } from '../ai/types'
import { capital, PLAIN, qualityName, sayMove, stripTags, type Voice } from '../explain/notation'
import { reasonText } from '../explain/templates'
import { occurrenceDetail, type HabitReport, type Occurrence } from './habits'

function example(found: Occurrence, voice: Voice): string {
  const move = sayMove(found.facts.fen, found.played, voice, { capital: true })
  const quality = qualityName(found.quality, voice.style).toLowerCase()
  const detail = capital(reasonText(occurrenceDetail(found, voice), voice.style))
  return stripTags(`Move ${Math.floor(found.index / 2) + 1}, ${move} (${quality}): ${detail}`)
}

/**
 * What to send the AI, or null when nothing was counted that it could summarize.
 * Across games only recurring patterns are sent, so one-off slips are not
 * presented as habits.
 */
export function habitRequest(
  report: HabitReport,
  scope: 'game' | 'all',
  firstTries = false,
  voice: Voice = PLAIN,
): HabitRequest | null {
  const patterns = scope === 'all' ? report.patterns.filter((p) => p.recurring) : report.patterns
  if (!patterns.length) return null
  return {
    style: voice.style,
    scope,
    // Left out otherwise, so that earlier cached summaries still match.
    ...(firstTries && { firstTries }),
    games: report.games,
    openingMoves: report.opening.moves,
    openingWeakMoves: report.opening.weak,
    laterMoves: report.later.moves,
    laterWeakMoves: report.later.weak,
    unexplained: report.unexplained,
    patterns: patterns.map(({ title, tentative, count, games, examples }) => ({
      title,
      tentative,
      count,
      games,
      examples: examples.map((e) => example(e, voice)),
    })),
  }
}
