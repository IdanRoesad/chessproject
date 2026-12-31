import { useEffect, useMemo, useRef, useState } from 'react'
import { evaluatePosition } from '../analysis/evaluate'
import { gradeMove, type MoveGrade, type PositionEval } from '../analysis/grade'
import { createStockfish, type UciEngine } from '../engine/uciEngine'
import { moveFacts, type MoveFacts } from '../facts/moveFacts'
import { lastMoveBy, type PlayerColor } from '../game/rules'

export interface Guide {
  /** Index of the user's last move, or -1 before there is one. */
  index: number
  /** Null while that move is still being analyzed. */
  result: { facts: MoveFacts; grade: MoveGrade; before: PositionEval; after: PositionEval } | null
  error: string | null
}

/**
 * Judges the user's last move during a game. It has its own full-strength
 * engine, apart from the weakened opponent. Does nothing while disabled.
 */
export function useGuide(moves: string[], color: PlayerColor | undefined, enabled: boolean): Guide {
  const engine = useRef<UciEngine | null>(null)
  // Kept for as long as the screen lives: a position seen again after an undo gets the
  // same evaluation, so it is explained the same way and AI answers are found in the cache.
  const evals = useRef(new Map<string, Promise<PositionEval>>())
  const [found, setFound] = useState<{ key: string; before: PositionEval; after: PositionEval } | null>(null)
  const [failure, setFailure] = useState<{ key: string; message: string } | null>(null)

  const index = color ? lastMoveBy(moves, color) : -1
  const key = moves.slice(0, index + 1).join(' ')
  const userToMove = color !== undefined && moves.length % 2 === (color === 'w' ? 0 : 1)

  const close = () => {
    engine.current?.dispose()
    engine.current = null
  }
  useEffect(() => close, [])

  useEffect(() => {
    if (!enabled) return close()
    let stale = false
    setFailure(null)

    const evaluate = (prefix: string[]) => {
      const id = prefix.join(' ')
      let promise = evals.current.get(id)
      if (!promise) {
        engine.current ??= createStockfish()
        const search = evaluatePosition(engine.current, prefix)
        // A search that failed or was cut off is tried again next time.
        search.catch(() => {
          if (evals.current.get(id) === search) evals.current.delete(id)
        })
        evals.current.set(id, (promise = search))
      }
      return promise
    }
    const fail = (reason: unknown) => {
      if (stale) return
      // Start afresh next time.
      close()
      setFailure({ key, message: reason instanceof Error ? reason.message : String(reason) })
    }

    if (index >= 0) {
      Promise.all([evaluate(moves.slice(0, index)), evaluate(moves.slice(0, index + 1))]).then(
        ([before, after]) => !stale && setFound({ key, before, after }),
        fail,
      )
    }
    // Analyzing while the user thinks makes the next answer arrive sooner.
    if (userToMove) evaluate(moves).catch(fail)
    return () => {
      stale = true
    }
  }, [enabled, moves, color])

  const result = useMemo(() => {
    if (!enabled || index < 0 || found?.key !== key) return null
    const grade = gradeMove(moves[index], found.before, found.after)
    return { ...found, grade, facts: moveFacts(moves, index, found.before, found.after, grade.quality) }
    // The key stands for the moves up to the one being judged.
  }, [enabled, found, key])

  return { index, result, error: failure?.key === key ? failure.message : null }
}
