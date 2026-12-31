import { useEffect, useMemo, useRef, useState } from 'react'
import { evaluatePosition } from '../analysis/evaluate'
import { gradeMove, type MoveGrade, type PositionEval } from '../analysis/grade'
import { createStockfish, type UciEngine } from '../engine/uciEngine'
import { moveFacts, type MoveFacts } from '../facts/moveFacts'

export interface BoardGuide {
  /** The moves the facts are about: the line so far, or the computer's move when nothing was played yet. */
  moves: string[]
  /** True when `moves` ends with the computer's own move, not one that was played. */
  suggested: boolean
  /** Null while the move is being analyzed. */
  result: { facts: MoveFacts; grade: MoveGrade; before: PositionEval; after: PositionEval } | null
  error: string | null
}

/**
 * Judges the last move of the line on the analysis board, at full strength. With no move made yet it
 * explains the computer's choice for the position instead. Has its own engine, closed while disabled.
 */
export function useBoardGuide(start: string, moves: string[], enabled: boolean): BoardGuide {
  const engine = useRef<UciEngine | null>(null)
  const evals = useRef(new Map<string, Promise<PositionEval>>())
  const key = `${start}|${moves.join(' ')}`
  const [found, setFound] = useState<{
    key: string
    line: string[]
    suggested: boolean
    before: PositionEval
    after: PositionEval
  } | null>(null)
  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null)

  const close = () => {
    engine.current?.dispose()
    engine.current = null
  }
  useEffect(() => close, [])

  useEffect(() => {
    if (!enabled) return close()
    let stale = false

    const evaluate = (line: string[]) => {
      const id = `${start}|${line.join(' ')}`
      let promise = evals.current.get(id)
      if (!promise) {
        engine.current ??= createStockfish()
        const search = evaluatePosition(engine.current, line, undefined, start)
        // A search that failed or was cut off is tried again next time.
        search.catch(() => {
          if (evals.current.get(id) === search) evals.current.delete(id)
        })
        evals.current.set(id, (promise = search))
      }
      return promise
    }

    async function judge() {
      const index = moves.length - 1
      const before = await evaluate(index >= 0 ? moves.slice(0, index) : [])
      const suggested = index < 0
      const line = suggested ? (before.best ? [before.best] : []) : moves
      if (!line.length) return // The game is over: there is no move to explain.
      const after = await evaluate(line)
      if (!stale) setFound({ key, line, suggested, before, after })
    }
    judge().catch((reason: unknown) => {
      if (stale) return
      close()
      setFailure({ key, message: reason instanceof Error ? reason.message : String(reason) })
    })
    return () => {
      stale = true
    }
  }, [enabled, key])

  const result = useMemo(() => {
    if (!enabled || found?.key !== key) return null
    const index = found.line.length - 1
    const grade = gradeMove(found.line[index], found.before, found.after)
    const facts = moveFacts(found.line, index, found.before, found.after, grade.quality, start)
    return { facts, grade, before: found.before, after: found.after }
  }, [enabled, found, key])

  return {
    moves: found?.key === key ? found.line : moves,
    suggested: found?.key === key ? found.suggested : moves.length === 0,
    result,
    error: failure?.key === key ? failure.message : null,
  }
}
