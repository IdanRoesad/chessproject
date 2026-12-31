import { useEffect, useRef, useState } from 'react'
import { analyzeBoard, type BoardAnalysis } from '../analysis/board'
import { createStockfish, type UciEngine } from '../engine/uciEngine'

export interface BoardResult {
  /** Null while the position is being analyzed. */
  analysis: BoardAnalysis | null
  error: string | null
}

/** Analyzes the position after `moves` at full strength, with its own engine. Stops when disabled. */
export function useBoardAnalysis(start: string, moves: string[], enabled: boolean): BoardResult {
  const engine = useRef<UciEngine | null>(null)
  // Positions seen again are not searched again.
  const known = useRef(new Map<string, BoardAnalysis>())
  const key = `${start}|${moves.join(' ')}`
  const [found, setFound] = useState<{ key: string; analysis: BoardAnalysis } | null>(null)
  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null)

  const close = () => {
    engine.current?.dispose()
    engine.current = null
  }
  useEffect(() => close, [])

  useEffect(() => {
    if (!enabled) return close()
    const cached = known.current.get(key)
    if (cached) return setFound({ key, analysis: cached })

    const abort = new AbortController()
    engine.current ??= createStockfish()
    analyzeBoard(engine.current, moves, start, abort.signal).then(
      (analysis) => {
        if (abort.signal.aborted) return
        known.current.set(key, analysis)
        setFound({ key, analysis })
      },
      (reason: unknown) => {
        if (abort.signal.aborted) return
        close()
        setFailure({ key, message: reason instanceof Error ? reason.message : String(reason) })
      },
    )
    return () => abort.abort()
  }, [enabled, key])

  return {
    analysis: enabled && found?.key === key ? found.analysis : null,
    error: failure?.key === key ? failure.message : null,
  }
}
