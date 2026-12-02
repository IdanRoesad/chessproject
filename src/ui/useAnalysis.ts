import { useEffect, useState } from 'react'
import { evaluatePosition } from '../analysis/evaluate'
import type { PositionEval } from '../analysis/grade'
import { createStockfish, type UciEngine } from '../engine/uciEngine'
import type { SavedGame } from '../game/record'
import { loadAnalysis, saveAnalysis } from '../storage/db'

/**
 * Analyzes every position of a game with its own full-strength engine, saving
 * progress so a later visit continues where this one stopped.
 */
export function useAnalysis(game: SavedGame) {
  const [positions, setPositions] = useState<PositionEval[]>([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const abort = new AbortController()
    let engine: UciEngine | null = null
    setError(null)

    async function run() {
      const total = game.moves.length + 1
      const done = (await loadAnalysis(game.id)).slice(0, total)
      if (abort.signal.aborted) return
      setPositions([...done])

      while (done.length < total) {
        engine ??= createStockfish()
        done.push(await evaluatePosition(engine, game.moves.slice(0, done.length), abort.signal))
        if (abort.signal.aborted) return
        setPositions([...done])
        await saveAnalysis(game.id, done)
      }
      engine?.dispose()
    }

    run().catch((reason: unknown) => {
      if (abort.signal.aborted) return
      setError(reason instanceof Error ? reason.message : String(reason))
    })
    return () => {
      abort.abort()
      engine?.dispose()
    }
  }, [game])

  return { positions, error, total: game.moves.length + 1 }
}
