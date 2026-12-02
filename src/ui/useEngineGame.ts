import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { chooseOpponentMove, opponentSearch } from '../engine/levels'
import { createStockfish, type UciEngine } from '../engine/uciEngine'
import { isWorthSaving, type SavedGame } from '../game/record'
import { gameResult, legalUciMoves, replay, type PlayerColor } from '../game/rules'
import { saveGame } from '../storage/db'

export interface GameSettings {
  color: PlayerColor
  rating: number
}

type Session = GameSettings & Pick<SavedGame, 'id' | 'createdAt'>

const MIN_REPLY_MS = 400

export type EngineGame = ReturnType<typeof useEngineGame>

export function useEngineGame() {
  const [settings, setSettings] = useState<Session | null>(null)
  const [moves, setMoves] = useState<string[]>([])
  const [resigned, setResigned] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const engine = useRef<UciEngine | null>(null)

  const chess = useMemo(() => replay(moves), [moves])
  const result = resigned ? 'You resigned.' : gameResult(chess)
  const playerTurn = settings !== null && !result && chess.turn() === settings.color
  const engineTurn = settings !== null && !result && chess.turn() !== settings.color

  /** The current game in saved form, or null before the player has moved. */
  const record = useMemo<SavedGame | null>(() => {
    if (!settings || !isWorthSaving(settings.color, moves)) return null
    const { id, createdAt, color, rating } = settings
    return { id, createdAt, color, rating, moves, resigned }
  }, [settings, moves, resigned])

  useEffect(() => {
    if (!record) return
    saveGame(record).then(
      () => setSaveError(null),
      () => setSaveError('This game could not be saved in the browser.'),
    )
  }, [record])

  useEffect(
    () => () => {
      engine.current?.dispose()
      engine.current = null
    },
    [],
  )

  useEffect(() => {
    if (!engineTurn || !settings || error) return
    const { rating } = settings
    const abort = new AbortController()
    const stockfish = (engine.current ??= createStockfish())
    const started = Date.now()

    async function reply() {
      const found = await stockfish.search(opponentSearch(rating, moves), abort.signal)
      await new Promise((r) => setTimeout(r, MIN_REPLY_MS - (Date.now() - started)))
      if (abort.signal.aborted) return
      const legal = legalUciMoves(replay(moves))
      const move = chooseOpponentMove(rating, found, legal)
      if (!legal.includes(move)) throw new Error(`The engine returned an illegal move: ${move}`)
      setMoves([...moves, move])
    }

    reply().catch((reason: unknown) => {
      if (abort.signal.aborted) return
      setError(reason instanceof Error ? reason.message : String(reason))
    })
    return () => abort.abort()
  }, [engineTurn, settings, moves, error])

  const load = useCallback((session: Session | null, nextMoves: string[], nextResigned: boolean) => {
    // A fresh engine clears its memory of the previous game.
    engine.current?.dispose()
    engine.current = null
    setError(null)
    setSaveError(null)
    setResigned(nextResigned)
    setMoves(nextMoves)
    setSettings(session)
  }, [])

  const start = useCallback(
    (next: GameSettings) =>
      load({ ...next, id: crypto.randomUUID(), createdAt: Date.now() }, [], false),
    [load],
  )

  const resume = useCallback(
    ({ moves, resigned, ...session }: SavedGame) => load(session, moves, resigned),
    [load],
  )

  /** Clears the board if it holds the game being deleted, so it is not saved again. */
  const discard = useCallback(
    (id: string) => {
      if (settings?.id === id) load(null, [], false)
    },
    [settings, load],
  )

  /** Plays the user's move. Returns false if it is not legal right now. */
  const play = useCallback(
    (move: string) => {
      if (!playerTurn || !legalUciMoves(chess).includes(move)) return false
      setMoves([...moves, move])
      return true
    },
    [playerTurn, chess, moves],
  )

  const resign = useCallback(() => setResigned(true), [])

  return {
    settings,
    chess,
    result,
    error,
    saveError,
    record,
    playerTurn,
    thinking: engineTurn && !error,
    start,
    resume,
    discard,
    play,
    resign,
  }
}
