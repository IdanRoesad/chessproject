import type { Chess } from 'chess.js'
import { useCallback, useEffect, useRef, useState } from 'react'
import { chooseOpponentMove, opponentSearch } from '../engine/levels'
import { createStockfish, type UciEngine } from '../engine/uciEngine'
import { gameResult, legalUciMoves } from '../game/rules'

/** The rating of the engine playing each side, or null for the user. */
export interface Players {
  w: number | null
  b: number | null
}

const MIN_MOVE_MS = 600

/**
 * Lets the engine play one or both sides from the position on the analysis board. Nothing here is saved
 * as a game. `onMove` is given each move the engine picks.
 */
export function usePlayOn(chess: Chess, start: string, moves: string[], onMove: (move: string) => void) {
  const [players, setPlayers] = useState<Players | null>(null)
  const [paused, setPaused] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [steps, setSteps] = useState(0)
  const engine = useRef<UciEngine | null>(null)
  const done = useRef(onMove)
  done.current = onMove

  const over = gameResult(chess) !== null
  const rating = players ? players[chess.turn()] : null
  const thinking = players !== null && rating !== null && !over && !paused && !error
  // One step lets a paused engine-vs-engine game make a single move.
  const stepping = players !== null && rating !== null && !over && paused && steps > 0 && !error

  const close = () => {
    engine.current?.dispose()
    engine.current = null
  }
  useEffect(() => close, [])

  useEffect(() => {
    if (!(thinking || stepping) || rating === null) return
    const abort = new AbortController()
    const stockfish = (engine.current ??= createStockfish())
    const began = Date.now()
    async function reply() {
      const found = await stockfish.search(opponentSearch(rating!, moves, start), abort.signal)
      await new Promise((r) => setTimeout(r, MIN_MOVE_MS - (Date.now() - began)))
      if (abort.signal.aborted) return
      const legal = legalUciMoves(chess)
      const move = chooseOpponentMove(rating!, found, legal)
      if (!legal.includes(move)) throw new Error(`The engine returned an illegal move: ${move}`)
      setSteps(0)
      done.current(move)
    }
    reply().catch((reason: unknown) => {
      if (abort.signal.aborted) return
      close()
      setError(reason instanceof Error ? reason.message : String(reason))
    })
    return () => abort.abort()
  }, [thinking, stepping, rating, start, moves.join(' ')])

  const begin = useCallback((next: Players) => {
    close()
    setError(null)
    setPaused(false)
    setSteps(0)
    setPlayers(next)
  }, [])

  const stop = useCallback(() => {
    close()
    setPlayers(null)
    setPaused(false)
    setError(null)
    setSteps(0)
  }, [])

  return {
    players,
    /** Whether the user, not the engine, is to move (always true when no engine is playing). */
    userMoves: players === null || players[chess.turn()] === null,
    thinking,
    paused,
    error,
    over,
    begin,
    stop,
    pause: useCallback(() => setPaused(true), []),
    resume: useCallback(() => {
      setError(null)
      setPaused(false)
    }, []),
    step: useCallback(() => {
      setError(null)
      setPaused(true)
      setSteps((n) => n + 1)
    }, []),
  }
}
