import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { Chessboard } from 'react-chessboard'
import {
  formatScore,
  gradeGame,
  QUALITIES,
  QUALITY_NAMES,
  QUALITY_SYMBOLS,
} from '../analysis/grade'
import { explain } from '../explain/templates'
import { moveFacts } from '../facts/moveFacts'
import { outcomeText, playerNames, type SavedGame } from '../game/record'
import { fromUci, replay } from '../game/rules'
import { downloadPgn } from './exportPgn'
import { MoveList } from './MoveList'
import { useAnalysis } from './useAnalysis'

const moveNumber = (index: number) => `${Math.floor(index / 2) + 1}${index % 2 === 0 ? '.' : '…'}`

export function ReplayScreen({ game, onBack }: { game: SavedGame; onBack: () => void }) {
  const [ply, setPly] = useState(0)
  const [showBest, setShowBest] = useState(false)
  const [flipped, setFlipped] = useState(false)
  const { positions, error, total } = useAnalysis(game)

  const sans = useMemo(() => replay(game.moves).history(), [game])
  const grades = useMemo(() => gradeGame(game.moves, positions), [game, positions])
  const qualities = grades.map((g) => g.quality)

  const goTo = (next: number) => {
    setShowBest(false)
    setPly(Math.min(Math.max(next, 0), game.moves.length))
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const next = { ArrowLeft: ply - 1, ArrowRight: ply + 1, Home: 0, End: game.moves.length }[event.key]
      if (next === undefined) return
      event.preventDefault()
      goTo(next)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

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
  const explanation = facts && explain(facts)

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

  const { white, black } = playerNames(game)
  const whiteBottom = (game.color === 'w') !== flipped

  return (
    <main>
      <div className="board">
        <Chessboard
          options={{
            id: 'replay',
            position: shown.fen(),
            boardOrientation: whiteBottom ? 'white' : 'black',
            squareStyles,
            arrows,
            allowDragging: false,
            allowDrawingArrows: false,
          }}
        />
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
          <button onClick={onBack}>← Saved games</button>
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
                : 'Analysis complete.')}
          </p>
        </section>

        <section className="card">
          <h2>{index < 0 ? 'Start position' : `${moveNumber(index)} ${sans[index]}`}</h2>
          {current && <p className="line">Evaluation: {formatScore(current.score, replay(game.moves.slice(0, ply)).turn())}</p>}
          {index >= 0 && !grade && <p className="hint">Not analyzed yet.</p>}
          {grade && (
            <>
              <p className="line">
                <span className={`mark ${grade.quality}`}>{QUALITY_SYMBOLS[grade.quality]}</span>{' '}
                <strong>{QUALITY_NAMES[grade.quality]}</strong>. Mover's winning chances:{' '}
                {Math.round(grade.before)}% → {Math.round(grade.after)}%
              </p>
            </>
          )}
          {facts && explanation && (
            <>
              <p className="line">{explanation.summary}</p>
              {explanation.reasons.length > 0 && (
                <ul className="reasons">
                  {explanation.reasons.map((reason) => (
                    <li key={reason}>{reason}</li>
                  ))}
                </ul>
              )}
              {explanation.notes.length > 0 && (
                <>
                  <p className="hint">Also different (not necessarily the cause):</p>
                  <ul className="reasons">
                    {explanation.notes.map((note) => (
                      <li key={note}>{note}</li>
                    ))}
                  </ul>
                </>
              )}
              {explanation.objective && (
                <p className="line">
                  <strong>Objective:</strong> {explanation.objective}
                </p>
              )}
              {betterExists && (
                <button onClick={() => setShowBest(!showBest)}>
                  {showBest ? 'Back to the game' : 'Show better move'}
                </button>
              )}
              {facts.bestLine.length > 0 && (
                <p className="hint">Engine's line: {facts.bestLine.join(' ')}</p>
              )}
              {grade.quality !== 'best' && facts.replyLine.length > 0 && (
                <p className="hint">
                  Expected after {facts.played}: {facts.replyLine.join(' ')}
                </p>
              )}
            </>
          )}
        </section>

        <section className="card">
          <MoveList moves={sans} qualities={qualities} ply={ply} onSelect={goTo} />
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
                    <span className={`mark ${quality}`}>{QUALITY_SYMBOLS[quality]}</span> {QUALITY_NAMES[quality]}
                  </th>
                  {[0, 1].map((side) => (
                    <td key={side}>{qualities.filter((q, i) => q === quality && i % 2 === side).length}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </aside>
    </main>
  )
}
