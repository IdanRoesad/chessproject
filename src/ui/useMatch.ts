import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createStockfish, type UciEngine } from '../engine/uciEngine'
import type { PositionEval } from '../analysis/grade'
import { advanceMatch, EMPTY_MATCH, rewindMatch, type MatchRecord, type Ratings } from '../game/match'
import { gameResult, replay } from '../game/rules'

export type Match = ReturnType<typeof useMatch>

type Engines = Record<'white' | 'black' | 'analyst', UciEngine>
type Mode = 'paused' | 'playing' | 'stepping'

/** Runs an engine-vs-engine game: continuously while playing, or one move per step. */
export function useMatch() {
  const [ratings, setRatings] = useState<Ratings | null>(null)
  const [record, setRecord] = useState<MatchRecord>(EMPTY_MATCH)
  const [mode, setMode] = useState<Mode>('paused')
  const [delay, setDelay] = useState(3000)
  const [error, setError] = useState<string | null>(null)
  const engines = useRef<Engines | null>(null)
  const delayRef = useRef(delay)
  delayRef.current = delay
  const lastMoveAt = useRef(0)
  const evals = useRef(new Map<string, PositionEval>())

  const chess = useMemo(() => replay(record.moves), [record])
  const result = gameResult(chess)
  const running = ratings !== null && mode !== 'paused' && !result && !error

  const close = () => {
    for (const engine of Object.values(engines.current ?? {})) engine.dispose()
    engines.current = null
  }
  useEffect(() => close, [])

  useEffect(() => {
    if (!running) return
    const abort = new AbortController()
    // Separate engines keep each side's strength and memory to itself.
    engines.current ??= { white: createStockfish(), black: createStockfish(), analyst: createStockfish() }
    const players = engines.current

    async function advance() {
      const next = await advanceMatch(players, ratings!, record, abort.signal, undefined, evals.current)
      if (mode === 'playing') {
        // Leaves the previous move on screen long enough to read about it.
        const wait = lastMoveAt.current + delayRef.current - Date.now()
        await new Promise((r) => setTimeout(r, wait))
      }
      if (abort.signal.aborted) return
      lastMoveAt.current = Date.now()
      setRecord(next)
      if (mode === 'stepping') setMode('paused')
    }

    advance().catch((reason: unknown) => {
      if (abort.signal.aborted) return
      close()
      setMode('paused')
      setError(reason instanceof Error ? reason.message : String(reason))
    })
    return () => abort.abort()
  }, [running, ratings, record, mode])

  const start = useCallback((next: Ratings) => {
    close()
    setError(null)
    setRecord(EMPTY_MATCH)
    setMode('paused')
    lastMoveAt.current = 0
    setRatings(next)
  }, [])

  /** Drops the moves after `ply` and plays on from there. */
  const resumeFrom = (ply: number) => {
    setRecord((current) => rewindMatch(current, ply))
    // Leaves the position on screen for a moment before the next move.
    lastMoveAt.current = Date.now()
    run('playing')
  }

  /** Also retries after an engine failure. */
  const run = (next: Mode) => {
    setError(null)
    setMode(next)
  }

  return {
    ratings,
    record,
    result,
    error,
    delay,
    setDelay,
    playing: mode === 'playing' && !result,
    stepping: mode === 'stepping' && !result,
    start,
    play: () => run('playing'),
    resumeFrom,
    step: () => run('stepping'),
    pause: useCallback(() => setMode('paused'), []),
  }
}
