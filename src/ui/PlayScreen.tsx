import { useState, type CSSProperties } from 'react'
import { Chessboard } from 'react-chessboard'
import { ratingLabel } from '../engine/levels'
import type { SavedGame } from '../game/record'
import { legalTargets, needsPromotion, type Promotion } from '../game/rules'
import { MoveList } from './MoveList'
import { SetupPanel } from './SetupPanel'
import type { EngineGame } from './useEngineGame'

const PROMOTIONS: [Promotion, string][] = [
  ['q', 'Queen'],
  ['r', 'Rook'],
  ['b', 'Bishop'],
  ['n', 'Knight'],
]

interface Props {
  game: EngineGame
  onReview: (game: SavedGame) => void
}

export function PlayScreen({ game, onReview }: Props) {
  const [selected, setSelected] = useState<string | null>(null)
  const [promotion, setPromotion] = useState<{ from: string; to: string } | null>(null)
  const { chess, settings, record } = game

  // A different game was started or resumed: drop any half-made move.
  const [shownId, setShownId] = useState(settings?.id)
  if (shownId !== settings?.id) {
    setShownId(settings?.id)
    setSelected(null)
    setPromotion(null)
  }

  /** Handles a drag or a second click. Returns true if the move was played. */
  const attempt = (from: string, to: string) => {
    setSelected(null)
    if (!game.playerTurn || !legalTargets(chess, from).includes(to)) return false
    if (needsPromotion(chess, from, to)) {
      setPromotion({ from, to })
      return false
    }
    return game.play(from + to)
  }

  const onSquareClick = (square: string) => {
    if (!game.playerTurn || promotion) return
    if (selected && legalTargets(chess, selected).includes(square)) attempt(selected, square)
    else setSelected(square !== selected && legalTargets(chess, square).length ? square : null)
  }

  const squareStyles: Record<string, CSSProperties> = {}
  const last = chess.history({ verbose: true }).at(-1)
  if (last) {
    squareStyles[last.from] = squareStyles[last.to] = { background: 'rgba(255, 214, 10, 0.4)' }
  }
  if (selected && game.playerTurn) {
    squareStyles[selected] = { background: 'rgba(40, 120, 220, 0.45)' }
    for (const to of legalTargets(chess, selected)) {
      squareStyles[to] = { ...squareStyles[to], boxShadow: 'inset 0 0 0 4px rgba(40, 120, 220, 0.6)' }
    }
  }

  const status =
    game.error ??
    game.result ??
    (!settings
      ? 'Choose a color and rating to start.'
      : game.thinking
        ? 'Engine is thinking…'
        : chess.isCheck()
          ? 'Your move. You are in check.'
          : 'Your move.')

  return (
    <main>
      <div className="board">
        <Chessboard
          options={{
            id: 'play',
            position: chess.fen(),
            boardOrientation: settings?.color === 'b' ? 'black' : 'white',
            squareStyles,
            allowDragging: game.playerTurn && !promotion,
            canDragPiece: ({ piece }) => piece.pieceType.startsWith(settings?.color ?? '-'),
            onPieceDrop: ({ sourceSquare, targetSquare }) =>
              targetSquare !== null && attempt(sourceSquare, targetSquare),
            onSquareClick: ({ square }) => onSquareClick(square),
          }}
        />
      </div>

      <aside>
        <p className={game.error ? 'status error' : 'status'} role="status">
          {status}
        </p>

        {game.saveError && <p className="status error">{game.saveError}</p>}

        {promotion && (
          <section className="card">
            <h2>Promote to</h2>
            <div className="row">
              {PROMOTIONS.map(([piece, name]) => (
                <button
                  key={piece}
                  onClick={() => {
                    game.play(promotion.from + promotion.to + piece)
                    setPromotion(null)
                  }}
                >
                  {name}
                </button>
              ))}
              <button onClick={() => setPromotion(null)}>Cancel</button>
            </div>
          </section>
        )}

        {settings && (
          <section className="card">
            <h2>
              You ({settings.color === 'w' ? 'White' : 'Black'}) vs Stockfish {ratingLabel(settings.rating)}
            </h2>
            <MoveList moves={chess.history()} />
            {!game.result && (
              <button
                onClick={() => {
                  setSelected(null)
                  setPromotion(null)
                  game.resign()
                }}
              >
                Resign
              </button>
            )}
            {game.result && record && (
              <button className="primary" onClick={() => onReview(record)}>
                Review game
              </button>
            )}
          </section>
        )}

        <SetupPanel onStart={game.start} />
      </aside>
    </main>
  )
}
