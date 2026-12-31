import type { UciEngine } from '../engine/uciEngine'
import type { SavedGame } from '../game/record'
import { loadAnalysis, saveAnalysis } from '../storage/db'
import { evaluatePosition } from './evaluate'
import { lineKey, missingTries, type Analysis } from './stored'

/**
 * Analyzes the positions of a game that are not yet stored, then those needed
 * for taken-back moves, saving after each one so a later call continues where
 * this one stopped.
 */
export async function analyzeGame(
  game: SavedGame,
  engine: () => Pick<UciEngine, 'search'>,
  signal: AbortSignal,
  onProgress: (analysis: Analysis) => void,
): Promise<void> {
  const total = game.moves.length + 1
  const stored = await loadAnalysis(game.id)
  let done: Analysis = { positions: stored.positions.slice(0, total), tries: stored.tries }
  if (signal.aborted) return
  onProgress(done)

  // A position set aside by a take-back does not need to be searched again.
  const evaluate = async (line: string[]) =>
    done.tries[lineKey(line)] ?? (await evaluatePosition(engine(), line, signal))
  const keep = async (next: Analysis) => {
    done = next
    onProgress(done)
    await saveAnalysis(game.id, done)
  }

  while (done.positions.length < total && !signal.aborted) {
    const found = await evaluate(game.moves.slice(0, done.positions.length))
    if (signal.aborted) return
    await keep({ ...done, positions: [...done.positions, found] })
  }
  for (const line of missingTries(game, done)) {
    if (signal.aborted) return
    const found = await evaluate(line)
    if (signal.aborted) return
    await keep({ ...done, tries: { ...done.tries, [lineKey(line)]: found } })
  }
}
