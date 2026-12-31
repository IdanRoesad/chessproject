import { useEffect, useState } from 'react'
import { analyzeGame } from '../analysis/analyzeGame'
import { missingTries, NO_ANALYSIS } from '../analysis/stored'
import { createStockfish, type UciEngine } from '../engine/uciEngine'
import type { SavedGame } from '../game/record'

/**
 * Analyzes every position of a game with its own full-strength engine, saving
 * progress so a later visit continues where this one stopped.
 */
export function useAnalysis(game: SavedGame) {
  const [analysis, setAnalysis] = useState(NO_ANALYSIS)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const abort = new AbortController()
    let engine: UciEngine | null = null
    setError(null)

    const start = () => (engine ??= createStockfish())
    analyzeGame(game, start, abort.signal, setAnalysis)
      .then(() => engine?.dispose())
      .catch((reason: unknown) => {
      if (abort.signal.aborted) return
      setError(reason instanceof Error ? reason.message : String(reason))
    })
    return () => {
      abort.abort()
      engine?.dispose()
    }
  }, [game])

  const total = game.moves.length + 1
  /** Whether the taken-back moves are still waiting to be judged. */
  const triesWaiting = missingTries(game, analysis).length > 0
  return { analysis, positions: analysis.positions, error, total, triesWaiting }
}
