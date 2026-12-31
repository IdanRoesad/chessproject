import { useMemo, useState, type CSSProperties } from 'react'
import {
  formatScore,
  gradeGame,
  QUALITIES,
} from '../analysis/grade'
import { chancesText, qualityName, qualitySymbol } from '../explain/notation'
import { moveFacts } from '../facts/moveFacts'
import { habitReport, isAnalyzed, scanGame, scanTries, takenBack } from '../habits/habits'
import { outcomeText, playerNames, type SavedGame } from '../game/record'
import { fromUci, replay } from '../game/rules'
import { Board } from './Board'
import { ExplanationView } from './ExplanationView'
import { downloadPgn } from './exportPgn'
import { HabitViews } from './HabitReportView'
import { MoveList } from './MoveList'
import { QualityLine } from './QualityLine'
import { useAnalysis } from './useAnalysis'
import { useVoice } from './useStyle'
import { MoveName } from './Rich'
import { useKeys } from './useKeys'
import type { Preview } from './WhyThisMove'

interface Props {
  game: SavedGame
  /** Position to open at, counted in half-moves. */
  startPly?: number
  backLabel: string
  onBack: () => void
}

export function ReplayScreen({ game, startPly = 0, backLabel, onBack }: Props) {
  const [ply, setPly] = useState(startPly)
  const [showBest, setShowBest] = useState(false)
  const [flipped, setFlipped] = useState(false)
  const voice = useVoice(game.color)
  /** A position from a compared line, shown in place of the game. */
  const [preview, setPreview] = useState<Preview | null>(null)
  const { analysis, positions, error, total, triesWaiting } = useAnalysis(game)

  const sans = useMemo(() => replay(game.moves).history(), [game])
  const grades = useMemo(() => gradeGame(game.moves, positions), [game, positions])
  const qualities = grades.map((g) => g.quality)

  const goTo = (next: number) => {
    setShowBest(false)
    setPly(Math.min(Math.max(next, 0), game.moves.length))
  }

  // While a line is on the board, the arrow keys step through it instead.
  useKeys(
    {
      ArrowLeft: () => goTo(ply - 1),
      ArrowRight: () => goTo(ply + 1),
      Home: () => goTo(0),
      End: () => goTo(game.moves.length),
    },
    // The arrows view stays on one move, so moving on through the game is fine there.
    !preview || preview.arrows !== undefined,
  )

  // The move that led to the position at `ply`.
  const index = ply - 1
  const grade = grades[index]
  const before = grade ? positions[index] : undefined
  const betterExists = before?.best != null && grade.quality !== 'best'
  const showingBest = showBest && betterExists

  const facts = useMemo(() => {
    const i = ply - 1
    if (!grades[i]) return null
    return moveFacts(game.moves, i, positions[i], positions[i + 1], grades[i].quality)
    // Later positions arriving from analysis do not change this move's facts.
  }, [game, ply, grades[ply - 1]?.quality])

  const habits = useMemo(
    () =>
      isAnalyzed(game, analysis)
        ? {
            final: habitReport([scanGame(game, analysis.positions)]),
            tries: habitReport([scanTries(game, analysis)]),
            takenBack: takenBack(game, analysis),
          }
        : null,
    [game, analysis],
  )

  const shown = replay(game.moves.slice(0, showingBest ? index : ply))
  const current = positions[ply]

  const squareStyles: Record<string, CSSProperties> = {}
  if (!showingBest && index >= 0) {
    const { from, to } = fromUci(game.moves[index])
    squareStyles[from] = squareStyles[to] = { background: 'rgba(255, 214, 10, 0.4)' }
  }

  const arrows = []
  if (showingBest && before?.best) {
    const best = fromUci(before.best)
    const played = fromUci(game.moves[index])
    arrows.push({ startSquare: played.from, endSquare: played.to, color: '#c0504d' })
    arrows.push({ startSquare: best.from, endSquare: best.to, color: '#2f8f5b' })
  }

  if (preview) {
    for (const square of Object.keys(squareStyles)) delete squareStyles[square]
    if (preview.from && preview.to) {
      squareStyles[preview.from] = squareStyles[preview.to] = { background: 'rgba(40, 160, 120, 0.4)' }
    }
    arrows.length = 0
    arrows.push(...(preview.arrows ?? []))
  }

  const { white, black } = playerNames(game)
  const whiteBottom = (game.color === 'w') !== flipped

  return (
    <main>
      <div className="board">
        <Board
          options={{
            id: 'replay',
            position: preview?.fen ?? shown.fen(),
            boardOrientation: whiteBottom ? 'white' : 'black',
            squareStyles,
            arrows,
            allowDragging: false,
            allowDrawingArrows: false,
          }}
        />
        {preview && <p className="status preview">{preview.note ?? 'Showing what may happen next, not the game.'}</p>}
        <div className="row controls">
          <button onClick={() => goTo(0)} disabled={ply === 0} aria-label="First move">
            ⏮
          </button>
          <button onClick={() => goTo(ply - 1)} disabled={ply === 0} aria-label="Previous move">
            ◀
          </button>
          <button onClick={() => goTo(ply + 1)} disabled={ply === game.moves.length} aria-label="Next move">
            ▶
          </button>
          <button onClick={() => goTo(game.moves.length)} disabled={ply === game.moves.length} aria-label="Last move">
            ⏭
          </button>
          <button onClick={() => setFlipped(!flipped)}>Flip</button>
          <span className="hint">Arrow keys also work.</span>
        </div>
      </div>

      <aside>
        <div className="row">
          <button onClick={onBack}>← {backLabel}</button>
          <button onClick={() => downloadPgn(game, positions)}>Export PGN</button>
        </div>

        <section className="card">
          <h2>
            {white} vs {black}
          </h2>
          <p className="hint">
            {outcomeText(game)} · {new Date(game.createdAt).toLocaleString()}
          </p>
          <p className={error ? 'status error' : 'status'} role="status">
            {error ??
              (positions.length < total
                ? `Analyzing… ${positions.length} of ${total} positions`
                : triesWaiting
                  ? 'Analyzing the moves you took back…'
                  : 'Analysis complete.')}
          </p>
        </section>

        <section className="card">
          <h2>
            {index < 0 ? (
              'Start position'
            ) : (
              <MoveName index={index} fen={replay(game.moves.slice(0, index)).fen()} san={sans[index]} voice={voice} />
            )}
          </h2>
          {current && (
            <p className="line">
              {voice.style === 'chess'
                ? `Evaluation: ${formatScore(current.score, replay(game.moves.slice(0, ply)).turn())}`
                : chancesText(current.score, replay(game.moves.slice(0, ply)).turn())}
            </p>
          )}
          {index >= 0 && !grade && <p className="hint">Not analyzed yet.</p>}
          {grade && (
            <QualityLine
              grade={grade}
              whose={facts?.mover === game.color ? 'Your' : index % 2 === 0 ? "White's" : "Black's"}
            />
          )}
          {facts && (
            <ExplanationView
              facts={facts}
              index={index}
              viewer={game.color}
              why={
                before?.best
                  ? {
                      moves: game.moves.slice(0, ply),
                      best: before.best,
                      after: positions[ply],
                      onPreview: setPreview,
                      onOpen: () => setShowBest(false),
                    }
                  : null
              }
            >
              {betterExists && (
                <button onClick={() => setShowBest(!showBest)}>
                  {showBest ? 'Back to the game' : 'Show better move'}
                </button>
              )}
            </ExplanationView>
          )}
        </section>

        <section className="card">
          <MoveList moves={sans} viewer={game.color} qualities={qualities} ply={ply} onSelect={goTo} />
          <table className="summary">
            <thead>
              <tr>
                <th />
                <th>White</th>
                <th>Black</th>
              </tr>
            </thead>
            <tbody>
              {QUALITIES.map((quality) => (
                <tr key={quality}>
                  <th>
                    <span className={`mark ${quality}`}>{qualitySymbol(quality, voice.style)}</span>{' '}
                    {qualityName(quality, voice.style)}
                  </th>
                  {[0, 1].map((side) => (
                    <td key={side}>{qualities.filter((q, i) => q === quality && i % 2 === side).length}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {habits && (
          <section className="card">
            <h2>Your patterns in this game</h2>
            <HabitViews {...habits} scope="game" onShow={goTo} />
          </section>
        )}
      </aside>
    </main>
  )
}
