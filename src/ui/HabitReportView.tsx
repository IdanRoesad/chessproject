import { useState } from 'react'
import { askHabits, cachedSummary, summarySource } from '../ai/client'
import type { HabitRequest } from '../ai/types'
import { qualitySymbol, sayMove, tagKnownMoves, tagsIn, type MoveTag, type Voice } from '../explain/notation'
import { occurrenceDetail, type HabitReport, type Occurrence, type Pattern, type TakenBack } from '../habits/habits'
import { habitRequest } from '../habits/request'
import type { SavedSummary } from '../habits/runs'
import { OPENING_MOVES } from '../facts/positional'
import { moveLabel } from '../game/rules'
import { Rich, Steps } from './Rich'
import { useStyle } from './useStyle'

/** Below this many games, a repeat can easily be chance. */
const FEW_GAMES = 5

interface Props {
  report: HabitReport
  scope: 'game' | 'all'
  /** The counts are of first tries rather than the moves left in the games. */
  firstTries?: boolean
  onShow: (example: Occurrence) => void
  /** The AI summary saved with the analysis, and what to do when a new one is asked for. */
  saved?: SavedSummary
  onSummary?: (summary: SavedSummary) => void
}

interface ViewsProps {
  final: HabitReport
  tries: HabitReport
  takenBack: TakenBack[]
  scope: 'game' | 'all'
  /** `ply` is the position to open in that game's replay. */
  onShow: (ply: number, gameId: string) => void
  saved?: SavedSummary
  onSummary?: (summary: SavedSummary) => void
}

/** Habits in the final moves and, when something was taken back, in the first tries too. */
export function HabitViews({ final, tries, takenBack, scope, onShow, saved, onSummary }: ViewsProps) {
  const [firstTries, setFirstTries] = useState(false)
  const [style] = useStyle()
  const show = (example: Occurrence) => onShow(example.ply, example.gameId)
  if (!takenBack.length) {
    return <HabitReportView report={final} scope={scope} onShow={show} saved={saved} onSummary={onSummary} />
  }

  const weak = takenBack.filter((t) => t.quality && t.quality !== 'best' && t.quality !== 'good').length
  return (
    <>
      <p className="line">
        You took back {takenBack.length} {takenBack.length === 1 ? 'move' : 'moves'}, {weak} of them weak.
      </p>
      {scope === 'game' && (
        <div className="row">
          {takenBack.map((t) => (
            <button
              key={`${t.index} ${t.played} ${t.ply}`}
              className="move"
              title="Open the position before it"
              onClick={() => onShow(t.ply, t.gameId)}
            >
              {style === 'chess' ? `${moveLabel(t.index)} ` : `Move ${Math.floor(t.index / 2) + 1}: `}
              <Rich
                text={sayMove(t.fen, t.played, { style, preview: true }, { capital: true })}
                flipped={t.index % 2 === 1}
                passive
              />
              {t.quality && <span className={`mark ${t.quality}`}>{qualitySymbol(t.quality, style)}</span>}
            </button>
          ))}
        </div>
      )}
      <div className="row">
        <button aria-pressed={!firstTries} onClick={() => setFirstTries(false)}>
          Final moves
        </button>
        <button aria-pressed={firstTries} onClick={() => setFirstTries(true)}>
          First tries
        </button>
      </div>
      <p className="hint">
        {firstTries
          ? 'The first move you tried in every position, including ones you took back.'
          : 'The moves left in the game after any take-backs.'}
      </p>
      <HabitReportView
        report={firstTries ? tries : final}
        scope={scope}
        firstTries={firstTries}
        onShow={show}
        saved={firstTries ? undefined : saved}
        onSummary={firstTries ? undefined : onSummary}
      />
    </>
  )
}

const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`)

/** The counted patterns, with their costliest examples, and an optional AI summary. */
export function HabitReportView({ report, scope, firstTries, onShow, saved, onSummary }: Props) {
  const { opening, later, unexplained, patterns, games } = report
  const recurring = patterns.filter((p) => p.recurring)
  const single = patterns.filter((p) => !p.recurring)
  const [style] = useStyle()
  const voice: Voice = { style, preview: true }
  const request = habitRequest(report, scope, firstTries, voice)
  const said = (example: Occurrence) => {
    const own: Voice = { ...voice, viewer: example.facts.mover }
    return {
      voice: own,
      move: sayMove(example.facts.fen, example.played, own, { capital: true }),
      detail: occurrenceDetail(example, own),
    }
  }
  // So that moves named in the AI summary can be highlighted too.
  const known = report.patterns.flatMap((p) =>
    p.examples.flatMap((e) => {
      const { move, detail } = said(e)
      return tagsIn([move, detail.text, ...(detail.steps ?? []).map((s) => s.move)])
    }),
  )

  const list = (shown: Pattern[]) => (
    <ul className="patterns">
      {shown.map((pattern) => (
        <li key={pattern.kind}>
          <strong>{pattern.title}</strong>
          <span className="hint">
            {times(pattern.count)}
            {scope === 'all' && ` in ${pattern.games} of ${games} games`}
            {pattern.tentative && ' · differs from the computer, not shown to be the reason'}
          </span>
          {pattern.examples.map((example, at) => {
            const { voice: own, move, detail } = said(example)
            const flipped = example.facts.mover === 'b'
            return (
              <div key={`${example.gameId} ${example.index} ${at}`} className="example">
                <div>
                  <button className="open" title="Open this position in the replay" onClick={() => onShow(example)}>
                    Open move {Math.floor(example.index / 2) + 1}
                  </button>{' '}
                  <strong>
                    <Rich text={move} flipped={flipped} />
                  </strong>
                  <span className={`mark ${example.quality}`}>{qualitySymbol(example.quality, style)}</span>
                  {example.takenBack && ' (taken back)'}
                  {scope === 'all' && ` (${new Date(example.createdAt).toLocaleDateString()})`}
                </div>
                <div>
                  <Rich text={detail.text} flipped={flipped} />
                </div>
                {detail.steps && <Steps steps={detail.steps} voice={own} />}
              </div>
            )
          })}
        </li>
      ))}
    </ul>
  )

  return (
    <>
      <p className="line">
        Mistakes of any size: {opening.weak} of {opening.moves} moves in the first {OPENING_MOVES}
        {later.moves > 0 && `, ${later.weak} of ${later.moves} after that`}.
      </p>
      {unexplained > 0 && (
        <p className="hint">
          No clear reason was detected for {unexplained} of them, so they may not appear below.
        </p>
      )}
      {scope === 'all' && games < FEW_GAMES && (
        <p className="hint">Only {games} analyzed {games === 1 ? 'game' : 'games'}: too few to be sure of a habit.</p>
      )}
      {!patterns.length && <p className="line">No patterns detected.</p>}

      {scope === 'game' ? (
        list(patterns)
      ) : (
        <>
          {recurring.length > 0 && list(recurring)}
          {patterns.length > 0 && !recurring.length && <p className="line">Nothing has recurred across games yet.</p>}
          {single.length > 0 && (
            <details>
              <summary>Seen in only one game ({single.length})</summary>
              {list(single)}
            </details>
          )}
        </>
      )}

      {request && <Summary key={JSON.stringify(request)} request={request} known={known} saved={saved} onSummary={onSummary} />}
    </>
  )
}

interface SummaryProps {
  request: HabitRequest
  known: MoveTag[]
  saved?: SavedSummary
  onSummary?: (summary: SavedSummary) => void
}

function Summary({ request, known, saved, onSummary }: SummaryProps) {
  const kept = saved?.style === request.style ? saved : undefined
  const [text, setText] = useState(() => kept?.text ?? cachedSummary(request))
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const ask = () => {
    setLoading(true)
    setError(null)
    askHabits(request)
      .then(
        (answer) => {
          setText(answer)
          onSummary?.({ text: answer, style: request.style, ai: summarySource(request) ?? null })
        },
        (reason: Error) => setError(reason.message),
      )
      .finally(() => setLoading(false))
  }

  return (
    <div className="ai">
      {text ? (
        <>
          <p className="hint">
            AI summary of the counts above{kept?.ai && ` (${kept.ai.replace(':', ', model ')})`}. It can make mistakes.
          </p>
          <p className="line answer">
            <Rich text={tagKnownMoves(text, known, request.style)} />
          </p>
        </>
      ) : (
        <div className="row">
          <button onClick={ask} disabled={loading}>
            {loading ? 'Asking…' : 'Summarize with AI'}
          </button>
        </div>
      )}
      {error && <p className="line error">{error}</p>}
    </div>
  )
}
