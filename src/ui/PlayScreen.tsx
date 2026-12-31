import { useState, type CSSProperties } from 'react'
import { ratingLabel } from '../engine/levels'
import type { SavedGame } from '../game/record'
import { legalTargets, needsPromotion, type Promotion } from '../game/rules'
import { Board } from './Board'
import { GuidePanel } from './GuidePanel'
import { MoveList } from './MoveList'
import { SetupPanel } from './SetupPanel'
import type { EngineGame } from './useEngineGame'
import { useGuide } from './useGuide'
import { useKeys } from './useKeys'
import { useStoredFlag } from './useStoredFlag'
import type { Preview } from './WhyThisMove'

const PROMOTIONS: [Promotion, string][] = [
  ['q', 'Queen'],
  ['r', 'Rook'],
  ['b', 'Bishop'],
  ['n', 'Knight'],
]

interface Props {
  game: EngineGame
  /** False while another screen is shown. */
  active: boolean
  onReview: (game: SavedGame) => void
}

export function PlayScreen({ game, active, onReview }: Props) {
  const [selected, setSelected] = useState<string | null>(null)
  const [promotion, setPromotion] = useState<{ from: string; to: string } | null>(null)
  const { chess, settings, record, moves } = game
  const [guideOn, setGuideOn] = useStoredFlag('guide')
  const guide = useGuide(moves, settings?.color, guideOn)
  /** A position from a compared line, shown in place of the game. */
  const [preview, setPreview] = useState<Preview | null>(null)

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
    if (!game.playerTurn || promotion || preview) return
    if (selected && legalTargets(chess, selected).includes(square)) attempt(selected, square)
    else setSelected(square !== selected && legalTargets(chess, square).length ? square : null)
  }

  /** Undo or redo, dropping any half-made move. */
  const travel = (action: () => void) => () => {
    setSelected(null)
    setPromotion(null)
    action()
  }
  const undo = travel(game.undo)
  const redo = travel(game.redo)
  // While a line is on the board, the arrow keys step through it instead.
  useKeys({ ArrowLeft: undo, ArrowRight: redo }, active && (!preview || preview.arrows !== undefined))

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

  if (preview) {
    for (const square of Object.keys(squareStyles)) delete squareStyles[square]
    if (preview.from && preview.to) {
      squareStyles[preview.from] = squareStyles[preview.to] = { background: 'rgba(40, 160, 120, 0.4)' }
    }
  }

  const status =
    game.error ??
    game.result ??
    (!settings
      ? 'Choose a color and rating to start.'
      : game.thinking
        ? 'The computer is thinking…'
        : chess.isCheck()
          ? 'Your move. You are in check.'
          : 'Your move.')

  return (
    <main>
      <div className="board">
        <Board
          options={{
            id: 'play',
            position: preview?.fen ?? chess.fen(),
            boardOrientation: settings?.color === 'b' ? 'black' : 'white',
            squareStyles,
            arrows: preview?.arrows ?? [],
            allowDragging: game.playerTurn && !promotion && !preview,
            canDragPiece: ({ piece }) => piece.pieceType.startsWith(settings?.color ?? '-'),
            onPieceDrop: ({ sourceSquare, targetSquare }) =>
              targetSquare !== null && attempt(sourceSquare, targetSquare),
            onSquareClick: ({ square }) => onSquareClick(square),
          }}
        />
        {preview && <p className="status preview">{preview.note ?? 'Showing what may happen next, not your game.'}</p>}
        {settings && (
          <div className="row controls">
            <button onClick={undo} disabled={!game.canUndo}>
              ◀ Undo
            </button>
            <button onClick={redo} disabled={!game.canRedo}>
              Redo ▶
            </button>
            <span className="hint">Arrow keys also work.</span>
          </div>
        )}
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
            <MoveList moves={chess.history()} viewer={settings.color} />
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

        <GuidePanel
          guide={guide}
          moves={moves}
          sans={chess.history()}
          color={settings?.color}
          enabled={guideOn}
          onToggle={setGuideOn}
          onPreview={setPreview}
          active={active}
        />

        <SetupPanel onStart={game.start} />
      </aside>
    </main>
  )
}
