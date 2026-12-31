import { useMemo, useState, type CSSProperties } from 'react'
import { gradeGame } from '../analysis/grade'
import { RATING_DEFAULT, ratingLabel, type Choice } from '../engine/levels'
import { moveFacts } from '../facts/moveFacts'
import type { Ratings } from '../game/match'
import { fromUci, replay } from '../game/rules'
import { Board } from './Board'
import { ExplanationView } from './ExplanationView'
import { MoveList } from './MoveList'
import { QualityLine } from './QualityLine'
import { RatingHint, RatingSlider } from './RatingSlider'
import { MoveName } from './Rich'
import { useKeys } from './useKeys'
import type { Match } from './useMatch'
import { useVoice } from './useStyle'
import type { Preview } from './WhyThisMove'

const SPEEDS = [
  [1000, '1 second'],
  [3000, '3 seconds'],
  [6000, '6 seconds'],
  [12000, '12 seconds'],
] as const

const NO_PURPOSE = 'No clear reason detected for this choice of piece and square.'

function choiceText(choice: Choice, rating: number): string {
  switch (choice.kind) {
    case 'limited':
      return `Chosen by Stockfish limited to ${rating}. It does not report why.`
    case 'ranked':
      return `The simulated ${ratingLabel(rating)} player took choice ${choice.rank} of ${choice.of} after looking only a few moves ahead.`
    case 'random':
      return `A random legal move, which the simulated ${ratingLabel(rating)} player makes now and then. There was no idea behind it.`
  }
}

function MatchSetup({ onStart }: { onStart: (ratings: Ratings) => void }) {
  const [white, setWhite] = useState(RATING_DEFAULT)
  const [black, setBlack] = useState(RATING_DEFAULT)
  return (
    <section className="card">
      <h2>New match</h2>
      <RatingSlider id="white-rating" label="White rating" value={white} onChange={setWhite} />
      <RatingSlider id="black-rating" label="Black rating" value={black} onChange={setBlack} />
      <RatingHint />
      <button className="primary" onClick={() => onStart({ white, black })}>
        Set up match
      </button>
    </section>
  )
}

export function WatchScreen({ match }: { match: Match }) {
  const { ratings, record, result, error, playing, stepping } = match
  const { moves, choices, positions } = record
  const voice = useVoice()
  /** An earlier position being looked at, or null to follow the game. */
  const [viewing, setViewing] = useState<number | null>(null)
  /** The position a "resume from here" is waiting to be confirmed for. */
  const [confirming, setConfirming] = useState<number | null>(null)
  const ply = Math.min(viewing ?? moves.length, moves.length)
  /** A position from a compared line, shown in place of the match. */
  const [preview, setPreview] = useState<Preview | null>(null)
  // The move that led to the position shown.
  const index = ply - 1

  const sans = useMemo(() => replay(moves).history(), [moves])
  const grades = useMemo(() => gradeGame(moves, positions), [moves, positions])
  const facts = useMemo(
    () =>
      index < 0
        ? null
        : moveFacts(moves, index, positions[index], positions[index + 1], grades[index].quality),
    // Later moves leave these three alone; resuming from an earlier point replaces them.
    [moves[index], positions[index], positions[index + 1]],
  )

  const shown = replay(moves.slice(0, ply))
  const squareStyles: Record<string, CSSProperties> = {}
  if (index >= 0) {
    const { from, to } = fromUci(moves[index])
    squareStyles[from] = squareStyles[to] = { background: 'rgba(255, 214, 10, 0.4)' }
  }

  if (preview) {
    for (const square of Object.keys(squareStyles)) delete squareStyles[square]
    if (preview.from && preview.to) {
      squareStyles[preview.from] = squareStyles[preview.to] = { background: 'rgba(40, 160, 120, 0.4)' }
    }
  }

  const status = !ratings
    ? 'Choose a rating for each side.'
    : (error ??
      result ??
      (playing
        ? 'Playing…'
        : stepping
          ? 'Thinking…'
          : moves.length
            ? 'Paused.'
            : 'Press Play or Step to begin.'))

  /** Shows the position after `next` moves, pausing the match. */
  const show = (next: number) => {
    match.pause()
    setConfirming(null)
    const clamped = Math.max(next, 0)
    setViewing(clamped < moves.length ? clamped : null)
  }
  // While a line is on the board, the arrow keys step through it instead.
  useKeys({ ArrowLeft: () => show(ply - 1), ArrowRight: () => show(ply + 1) }, !preview || preview.arrows !== undefined)
  const later = moves.length - ply

  /** Returns to the latest position before carrying on. */
  const follow = (action: () => void) => () => {
    setViewing(null)
    setConfirming(null)
    action()
  }

  return (
    <main>
      <div className="board">
        <Board
          options={{
            id: 'watch',
            position: preview?.fen ?? shown.fen(),
            squareStyles,
            arrows: preview?.arrows ?? [],
            allowDragging: false,
            allowDrawingArrows: false,
          }}
        />
        {preview && <p className="status preview">{preview.note ?? 'Showing what may happen next, not the match.'}</p>}
        {ratings && (
          <div className="row controls">
            {playing ? (
              <button className="primary" onClick={match.pause}>
                Pause
              </button>
            ) : (
              <button className="primary" onClick={follow(match.play)} disabled={result !== null}>
                Play
              </button>
            )}
            <button onClick={follow(match.step)} disabled={playing || stepping || result !== null}>
              Step
            </button>
            <button onClick={() => show(ply - 1)} disabled={ply === 0} aria-label="Back one move">
              ◀
            </button>
            <button onClick={() => show(ply + 1)} disabled={later === 0} aria-label="Forward one move">
              ▶
            </button>
            <label className="choice">
              Time per move
              <select value={match.delay} onChange={(e) => match.setDelay(Number(e.target.value))}>
                {SPEEDS.map(([ms, name]) => (
                  <option key={ms} value={ms}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
        {later > 0 && (
          <div className="row controls">
            {confirming === ply ? (
              <>
                <span className="line">
                  Replace the {later === 1 ? 'later move' : `${later} later moves`}?
                </span>
                <button className="danger" onClick={follow(() => match.resumeFrom(ply))}>
                  Replace and play on
                </button>
                <button onClick={() => setConfirming(null)}>Keep them</button>
              </>
            ) : (
              <>
                <button onClick={() => setConfirming(ply)}>Resume from here</button>
                <span className="hint">
                  Showing move {ply} of {moves.length}. Play and Step carry on from the latest.
                </span>
              </>
            )}
          </div>
        )}
      </div>

      <aside>
        <p className={error ? 'status error' : 'status'} role="status">
          {status}
        </p>

        {ratings && (
          <section className="card">
            <h2>
              White {ratingLabel(ratings.white)} vs Black {ratingLabel(ratings.black)}
            </h2>
            {!facts && <p className="hint">Each move is explained here.</p>}
            {facts && (
              <>
                <h2>
                  <MoveName index={index} fen={replay(moves.slice(0, index)).fen()} san={sans[index]} voice={voice} />
                </h2>
                <p className="line">
                  {choiceText(choices[index], index % 2 === 0 ? ratings.white : ratings.black)}
                </p>
                <QualityLine grade={grades[index]} whose={index % 2 === 0 ? "White's" : "Black's"} />
                <p className="hint">
                  The verdict and "the computer" below mean the full-strength analysis, not either player.
                </p>
                <ExplanationView
                  key={index}
                  facts={facts}
                  index={index}
                  noReason={NO_PURPOSE}
                  holdAi={playing}
                  why={
                    positions[index].best
                      ? {
                          moves: moves.slice(0, ply),
                          best: positions[index].best!,
                          after: positions[ply],
                          onPreview: setPreview,
                          // A running match would move on and close the comparison.
                          onOpen: () => show(ply),
                        }
                      : null
                  }
                />
              </>
            )}
          </section>
        )}

        {moves.length > 0 && (
          <section className="card">
            <MoveList
              moves={sans}
              qualities={grades.map((g) => g.quality)}
              ply={ply}
              onSelect={show}
            />
            <p className="hint">Click a move to pause and read about it.</p>
          </section>
        )}

        <MatchSetup
          onStart={(next) => {
            setViewing(null)
            setConfirming(null)
            match.start(next)
          }}
        />
      </aside>
    </main>
  )
}
