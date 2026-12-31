import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { winChance } from '../analysis/grade'
import { chancesText } from '../explain/notation'
import { moveFacts } from '../facts/moveFacts'
import { fromUci, replay, type PlayerColor } from '../game/rules'
import { LABEL_ORDER, LABELS, labelGame, summarize, type Judged, type Label } from '../review/labels'
import { habitsBlocker, newReview, sameGame, type Review, type Side } from '../review/review'
import { readPgn, type ImportedGame, type ParsedGame } from '../review/pgnImport'
import { REVIEW_SETTINGS } from '../review/settings'
import { Board } from './Board'
import { EvalGraph } from './EvalGraph'
import { ExplanationView } from './ExplanationView'
import { MoveList } from './MoveList'
import { MoveName } from './Rich'
import { useKeys } from './useKeys'
import { useReviews } from './useReviews'
import { useVoice } from './useStyle'
import type { Preview } from './WhyThisMove'

/** A position to hand to the analysis board. */
export interface BoardRequest {
  start: string
  moves: string[]
  /** Also begin a game against the computer from it. */
  play: boolean
}

/** A review to open at a move, asked for by another screen. */
export interface OpenReview {
  id: string
  ply: number
}

interface Props {
  /** False while another screen is shown. */
  active: boolean
  open: OpenReview | null
  onBoard: (request: BoardRequest) => void
}

const SIDES: [Side, string][] = [
  ['w', 'White'],
  ['b', 'Black'],
  ['both', 'Both'],
]

const names = (review: Review) => `${review.headers.white || 'Unknown'} vs ${review.headers.black || 'Unknown'}`
const details = (review: Review) =>
  [review.headers.result === '*' ? 'unfinished' : review.headers.result, review.headers.date.replace(/\.\?\?/g, ''), review.headers.event].filter(Boolean).join(' · ')

/** Imports games, analyzes them and shows each move's label. */
export function ReviewScreen({ active, open, onBoard }: Props) {
  const store = useReviews()
  const [shownId, setShownId] = useState<string | null>(null)
  // A new `visit` moves the board to `ply`, even when the same review is asked for again.
  const [at, setAt] = useState({ ply: 0, visit: 0 })
  const shown = store.reviews?.find((r) => r.id === shownId) ?? null

  const show = (id: string | null, ply = 0) => {
    setAt((current) => ({ ply, visit: current.visit + 1 }))
    setShownId(id)
  }
  useEffect(() => {
    if (open) show(open.id, open.ply)
  }, [open])

  if (shown) {
    return (
      <ReviewView
        key={`${shown.id} ${at.visit}`}
        review={shown}
        startPly={at.ply}
        active={active}
        store={store}
        onBack={() => show(null)}
        onBoard={onBoard}
      />
    )
  }

  const importGame = (game: ImportedGame, side: Side) => {
    const known = store.reviews?.find((r) => sameGame(r, game))
    if (known) {
      // The same game again: open the saved review rather than analyzing it a second time.
      if (known.side !== side) store.update(known.id, { side })
      return show(known.id)
    }
    const review = newReview(game, side)
    store.add(review).then(() => store.analyze(review.id, REVIEW_SETTINGS.depth))
    show(review.id)
  }

  return (
    <main className="review-list">
      <ImportPanel ready={store.reviews !== null} onImport={importGame} />
      <section className="card games">
        <h2>Your reviews</h2>
        {store.error && <p className="status error">{store.error}</p>}
        {!store.reviews && !store.error && <p className="line">Loading…</p>}
        {store.reviews?.length === 0 && <p className="line">No reviews yet. Import a game to start.</p>}
        <ul>
          {store.reviews?.map((review) => (
            <li key={review.id}>
              <div>
                <strong>{names(review)}</strong>
                <div className="hint">
                  {details(review)}
                  {details(review) && ' · '}
                  {store.running?.id === review.id
                    ? 'analyzing…'
                    : review.done
                      ? `reviewed at depth ${review.done.depth}`
                      : 'not finished'}
                </div>
              </div>
              <div className="row">
                <button onClick={() => show(review.id)}>Open</button>
                <button
                  onClick={() => {
                    if (confirm(`Delete the review of ${names(review)}?`)) store.remove(review.id)
                  }}
                >
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </main>
  )
}

function ImportPanel({ ready, onImport }: { ready: boolean; onImport: (game: ImportedGame, side: Side) => void }) {
  const [text, setText] = useState('')
  const [games, setGames] = useState<ParsedGame[]>([])
  const [chosen, setChosen] = useState(0)
  const [side, setSide] = useState<Side>('w')
  const [error, setError] = useState<string | null>(null)

  const read = (pgn: string) => {
    const result = readPgn(pgn)
    if ('error' in result) {
      setGames([])
      return setError(result.error)
    }
    setError(null)
    setGames(result.games)
    setChosen(Math.max(0, result.games.findIndex((g) => 'game' in g)))
  }

  const picked = games[chosen]

  return (
    <section className="card games">
      <h2>Import a game</h2>
      <label>
        PGN
        <textarea
          rows={6}
          value={text}
          placeholder="Paste one or more games here"
          onChange={(e) => {
            setText(e.target.value)
            setGames([])
            setError(null)
          }}
        />
      </label>
      <div className="row">
        <button onClick={() => read(text)} disabled={!text.trim()}>
          Read PGN
        </button>
        <label className="choice">
          or upload a file
          <input
            type="file"
            accept=".pgn,application/x-chess-pgn,text/plain"
            onChange={(e) => {
              const file = e.target.files?.[0]
              // Cleared so that choosing the same file again is noticed.
              e.target.value = ''
              if (!file) return
              file.text().then(
                (content) => {
                  setText(content)
                  read(content)
                },
                () => setError('That file could not be opened.'),
              )
            }}
          />
        </label>
      </div>
      {error && <p className="status error">{error}</p>}

      {games.length > 1 && (
        <>
          <p className="line">
            {games.length} games found
            {games.some((g) => 'error' in g) && `, ${games.filter((g) => 'error' in g).length} of them unreadable`}. Choose
            one:
          </p>
          <ul className="pick">
            {games.map((g, i) => (
              <li key={g.number}>
                <label className="choice">
                  <input type="radio" name="game" checked={chosen === i} onChange={() => setChosen(i)} />
                  {g.number}. {g.title}
                  {'error' in g && <span className="error"> (cannot be read)</span>}
                </label>
              </li>
            ))}
          </ul>
        </>
      )}

      {picked && 'error' in picked && (
        <p className="status error">
          {games.length > 1 ? `Game ${picked.number}: ` : ''}
          {picked.error}
        </p>
      )}
      {picked && 'game' in picked && (
        <>
          <p className="line">
            <strong>{picked.title}</strong>
            {' · '}
            {Math.ceil(picked.game.moves.length / 2)} moves
            {picked.game.headers.event && ` · ${picked.game.headers.event}`}
          </p>
          <fieldset>
            <legend>I played</legend>
            {SIDES.map(([value, label]) => (
              <label key={value} className="choice">
                <input type="radio" name="side" checked={side === value} onChange={() => setSide(value)} />
                {value === 'both' ? 'Review both sides' : label}
              </label>
            ))}
          </fieldset>
          <button className="primary" disabled={!ready} onClick={() => onImport(picked.game, side)}>
            Review this game
          </button>
        </>
      )}
    </section>
  )
}

interface ViewProps {
  review: Review
  startPly: number
  active: boolean
  store: ReturnType<typeof useReviews>
  onBack: () => void
  onBoard: (request: BoardRequest) => void
}

function ReviewView({ review, startPly, active, store, onBack, onBoard }: ViewProps) {
  const { moves, start, side } = review
  const [ply, setPly] = useState(startPly)
  const [showBest, setShowBest] = useState(false)
  const [flipped, setFlipped] = useState(false)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [depth, setDepth] = useState(review.partial?.depth ?? review.done?.depth ?? REVIEW_SETTINGS.depth)
  const viewer: PlayerColor | undefined = side === 'both' ? undefined : side
  const voice = useVoice(viewer)

  const running = store.running?.id === review.id ? store.running : null
  // A finished review stays on screen while a new one is being made.
  const run = review.done ?? running?.run ?? review.partial
  const judged = useMemo(() => (run ? labelGame(start, moves, run) : []), [start, moves, run])

  const chess = useMemo(() => replay(moves, start), [moves, start])
  const sans = useMemo(() => chess.history(), [chess])
  const blackFirst = start.split(' ')[1] === 'b'
  const offset = 2 * (Number(start.split(' ')[5] ?? 1) - 1) + (blackFirst ? 1 : 0)
  const colorOf = (index: number): PlayerColor => ((index % 2 === 0) !== blackFirst ? 'w' : 'b')
  const mine = (index: number) => side === 'both' || colorOf(index) === side

  const goTo = (next: number) => {
    setShowBest(false)
    setPreview(null)
    setPly(Math.min(Math.max(next, 0), moves.length))
  }
  useKeys(
    {
      ArrowLeft: () => goTo(ply - 1),
      ArrowRight: () => goTo(ply + 1),
      Home: () => goTo(0),
      End: () => goTo(moves.length),
    },
    active && (!preview || preview.arrows !== undefined),
  )

  // Positions right after a move worth stopping at.
  const mistakes = judged.flatMap((j, i) => (mine(i) && REVIEW_SETTINGS.stepThrough.includes(j.label) ? [i + 1] : []))
  const previousMistake = [...mistakes].reverse().find((p) => p < ply)
  const nextMistake = mistakes.find((p) => p > ply)

  const index = ply - 1
  const found: Judged | undefined = judged[index]
  const before = found ? run!.positions[index] : undefined
  const betterExists = before?.best != null && before.best !== moves[index] && found!.grade.quality !== 'best'
  const showingBest = showBest && betterExists

  const facts = useMemo(() => {
    if (!found) return null
    return moveFacts(moves, index, run!.positions[index], run!.positions[index + 1], found.grade.quality, start)
  }, [review.id, index, run?.depth, found?.grade.quality])

  const shownChess = replay(moves.slice(0, showingBest ? index : ply), start)
  const squareStyles: Record<string, CSSProperties> = {}
  let arrows: { startSquare: string; endSquare: string; color: string }[] = []
  if (index >= 0) {
    const played = fromUci(moves[index])
    if (!showingBest) squareStyles[played.from] = squareStyles[played.to] = { background: 'rgba(255, 214, 10, 0.4)' }
    const color = found ? LABELS[found.label].color : '#888888'
    arrows.push({ startSquare: played.from, endSquare: played.to, color })
    if (before?.best && before.best !== moves[index]) {
      const best = fromUci(before.best)
      arrows.push({ startSquare: best.from, endSquare: best.to, color: LABELS.best.color })
    }
  }
  if (preview) {
    for (const square of Object.keys(squareStyles)) delete squareStyles[square]
    if (preview.from && preview.to) {
      squareStyles[preview.from] = squareStyles[preview.to] = { background: 'rgba(40, 160, 120, 0.4)' }
    }
    arrows = preview.arrows ?? []
  }

  const whiteBottom = (side !== 'b') !== flipped
  const chances = (run?.positions ?? []).map((p, i) => {
    const whiteToMove = (i % 2 === 0) !== blackFirst
    // A drawn or mated final position is scored like any other.
    return winChance(whiteToMove ? p.score : -p.score)
  })
  const dots = judged.flatMap((j, i) =>
    ['brilliant', 'great', 'mistake', 'blunder'].includes(j.label)
      ? [{ ply: i + 1, color: LABELS[j.label].color, name: `${LABELS[j.label].name}: ${sans[i]}` }]
      : [],
  )

  const totals = useMemo(() => summarize(judged, blackFirst), [judged, blackFirst])
  const worst = judged
    .map((j, i) => ({ ...j, index: i }))
    .filter((j) => mine(j.index) && ['inaccuracy', 'mistake', 'blunder'].includes(j.label))
    .sort((a, b) => b.drop - a.drop)
    .slice(0, 5)

  const numbered = (i: number) => `${Math.floor((offset + i) / 2) + 1}${(offset + i) % 2 === 0 ? '.' : '…'}`
  const blocker = habitsBlocker(review)
  const analyzed = running?.run?.positions.length ?? 0
  const paused = !running && review.partial

  return (
    <main>
      <div className="board">
        <Board
          options={{
            id: 'review',
            position: preview?.fen ?? shownChess.fen(),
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
          <button onClick={() => goTo(ply + 1)} disabled={ply === moves.length} aria-label="Next move">
            ▶
          </button>
          <button onClick={() => goTo(moves.length)} disabled={ply === moves.length} aria-label="Last move">
            ⏭
          </button>
          <button onClick={() => goTo(previousMistake!)} disabled={previousMistake === undefined}>
            Previous mistake
          </button>
          <button onClick={() => goTo(nextMistake!)} disabled={nextMistake === undefined}>
            Next mistake
          </button>
          <button onClick={() => setFlipped(!flipped)}>Flip</button>
        </div>
        {chances.length > 1 && (
          <>
            <EvalGraph chances={chances} total={moves.length + 1} ply={ply} dots={dots} onSelect={goTo} />
            <p className="hint">White's winning chances. Click to jump to a move.</p>
          </>
        )}
      </div>

      <aside>
        <div className="row">
          <button onClick={onBack}>← All reviews</button>
        </div>

        <section className="card">
          <h2>{names(review)}</h2>
          <p className="hint">{details(review) || 'No result or date given.'}</p>
          <fieldset>
            <legend>I played</legend>
            {SIDES.map(([value, label]) => (
              <label key={value} className="choice">
                <input type="radio" name="review-side" checked={side === value} onChange={() => store.update(review.id, { side: value })} />
                {label}
              </label>
            ))}
          </fieldset>
          <label className="choice">
            <input
              type="checkbox"
              checked={review.includeInHabits && !blocker}
              disabled={blocker !== null}
              onChange={(e) => store.update(review.id, { includeInHabits: e.target.checked })}
            />
            Include in habits
          </label>
          {blocker && <p className="hint">{blocker}</p>}

          {store.error && <p className="status error">{store.error}</p>}
          {running ? (
            <>
              <p className="status" role="status">
                Analyzing at depth {running.run?.depth ?? depth}: {analyzed} of {moves.length + 1} positions
              </p>
              <progress value={analyzed} max={moves.length + 1} />
              <button onClick={store.cancel}>Cancel</button>
              {review.done && <p className="hint">The depth {review.done.depth} review is shown until this finishes.</p>}
            </>
          ) : (
            <>
              <p className="hint" role="status">
                {review.done ? `Reviewed at depth ${review.done.depth}.` : 'Not finished yet.'}
                {paused && ` Stopped after ${review.partial!.positions.length} of ${moves.length + 1} positions at depth ${review.partial!.depth}.`}
              </p>
              <div className="row">
                <label className="choice">
                  Depth
                  <select value={depth} onChange={(e) => setDepth(Number(e.target.value))}>
                    {REVIEW_SETTINGS.depths.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  onClick={() => store.analyze(review.id, depth)}
                  disabled={review.done?.depth === depth && !review.partial}
                >
                  {review.partial?.depth === depth ? 'Continue' : review.done ? 'Re-analyze' : 'Analyze'}
                </button>
              </div>
            </>
          )}
        </section>

        <section className="card">
          <h2>
            {index < 0 ? (
              'Start position'
            ) : (
              <MoveName index={offset + index} fen={replay(moves.slice(0, index), start).fen()} san={sans[index]} voice={voice} />
            )}
          </h2>
          {run?.positions[ply] && (
            <p className="line">{chancesText(run.positions[ply].score, replay(moves.slice(0, ply), start).turn())}</p>
          )}
          {index >= 0 && !found && <p className="hint">Not analyzed yet.</p>}
          {found && (
            <>
              <p className="line">
                <span className="mark" style={{ color: LABELS[found.label].color }}>
                  {LABELS[found.label].icon}
                </span>{' '}
                <strong>{LABELS[found.label].name}</strong>. Winning chances {Math.round(found.grade.before)}% →{' '}
                {Math.round(found.grade.after)}%
              </p>
              {found.checks ? (
                <details open>
                  <summary>Why it is {LABELS[found.label].name}</summary>
                  <ul className="reasons">
                    {found.checks.map((check) => (
                      <li key={check.text}>{check.text}</li>
                    ))}
                  </ul>
                </details>
              ) : (
                <p className="hint">{found.why}</p>
              )}
              {arrows.length > 1 && !preview && <p className="hint">Green arrow: the computer's choice.</p>}
            </>
          )}
          {facts && found && (
            <ExplanationView
              key={index}
              facts={facts}
              index={offset + index}
              viewer={viewer}
              why={
                before?.best
                  ? {
                      moves: moves.slice(0, ply),
                      best: before.best,
                      after: run!.positions[ply],
                      onPreview: setPreview,
                      onOpen: () => setShowBest(false),
                      keys: active,
                      start,
                      offset,
                    }
                  : null
              }
            >
              {betterExists && (
                <button onClick={() => setShowBest(!showBest)}>{showBest ? 'Back to the game' : 'Show better move'}</button>
              )}
            </ExplanationView>
          )}
          <div className="row">
            <button onClick={() => onBoard({ start, moves: moves.slice(0, ply), play: false })}>Open in analysis board</button>
            <button onClick={() => onBoard({ start, moves: moves.slice(0, ply), play: true })}>Play on from here</button>
          </div>
        </section>

        <section className="card">
          <MoveList
            moves={sans}
            viewer={viewer}
            start={start}
            ply={ply}
            onSelect={goTo}
            marks={judged.map((j) => LABELS[j.label])}
          />
        </section>

        {judged.length > 0 && (
          <section className="card">
            <h2>Summary</h2>
            <table className="summary">
              <thead>
                <tr>
                  <th />
                  <th>White{side === 'w' && ' (you)'}</th>
                  <th>Black{side === 'b' && ' (you)'}</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th>Accuracy</th>
                  {[totals.w, totals.b].map((t, i) => (
                    <td key={i}>
                      <strong>{t.accuracy === null ? '–' : `${t.accuracy.toFixed(1)}%`}</strong>
                    </td>
                  ))}
                </tr>
                {LABEL_ORDER.map((label: Label) => (
                  <tr key={label}>
                    <th>
                      <span className="mark" style={{ color: LABELS[label].color }}>
                        {LABELS[label].icon}
                      </span>{' '}
                      {LABELS[label].name}
                    </th>
                    <td>{totals.w.counts[label]}</td>
                    <td>{totals.b.counts[label]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="hint">Accuracy is this app's estimate and will differ from other sites.</p>
            <h3>Biggest mistakes</h3>
            {worst.length === 0 && <p className="line">None found.</p>}
            <div className="row">
              {worst.map((j) => (
                <button key={j.index} className="move" onClick={() => goTo(j.index + 1)}>
                  {numbered(j.index)} {sans[j.index]}{' '}
                  <span className="mark" style={{ color: LABELS[j.label].color }}>
                    {LABELS[j.label].icon}
                  </span>{' '}
                  <span className="hint">−{Math.round(j.drop)}</span>
                </button>
              ))}
            </div>
          </section>
        )}
      </aside>
    </main>
  )
}
