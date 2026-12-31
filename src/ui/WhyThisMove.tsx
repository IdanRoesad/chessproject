import type { Color } from 'chess.js'
import type { Arrow } from 'react-chessboard'
import { useEffect, useMemo, useState } from 'react'
import type { CompareRequest } from '../ai/types'
import { evaluatePosition } from '../analysis/evaluate'
import { settleLine } from '../analysis/extend'
import type { PositionEval, Quality } from '../analysis/grade'
import { createStockfish } from '../engine/uciEngine'
import { explainComparison } from '../explain/compareText'
import { sayMove, steps, stripTags, tagsIn } from '../explain/notation'
import { compareMoves, type Side } from '../facts/compare'
import { fromUci, replay } from '../game/rules'
import { AskAi } from './AskAi'
import { Rich, Steps } from './Rich'
import { useKeys } from './useKeys'
import { useVoice } from './useStyle'

/** A position from the comparison, to be shown on the board. */
export interface Preview {
  fen: string
  from?: string
  to?: string
  /** Set for the position before the move, with both choices marked. */
  arrows?: Arrow[]
  note?: string
}

export interface WhyProps {
  /** Moves up to and including the one being asked about. */
  moves: string[]
  /** The computer's preferred move in its place, in UCI form. */
  best: string
  /** Full-strength evaluation of the position after the move played. */
  after: PositionEval
  /** Shows a position on the screen's board; null returns it to the game. */
  onPreview: (preview: Preview | null) => void
  /** Called when the comparison is opened. */
  onOpen?: () => void
  /** Whether the arrow keys may step through a line. */
  keys?: boolean
  /** FEN the moves were played from, when the game did not begin in the usual position. */
  start?: string
  /** Half-moves played before the first of `moves`, for the move number. */
  offset?: number
}

interface Props extends WhyProps {
  /** The user's color, if the user is playing. */
  viewer?: Color
  summary: string
  quality: Quality
  open: boolean
  onToggle: (open: boolean) => void
}

/** Both positions, with their expected lines followed far enough. */
interface Lines {
  after: PositionEval
  afterBest: PositionEval
}

// The position after the engine's move is the only one the screens have not analyzed already.
const found = new Map<string, Lines>()

/**
 * The summary line with its "Why this move?" button, and the comparison it opens.
 * Give it a new `key` when the move changes.
 */
export function WhyThisMove(props: Props) {
  const { moves, best, after, onPreview, onOpen, keys = true, start, offset = 0, viewer, summary, quality, open, onToggle } = props
  const index = moves.length - 1
  const voice = useVoice(viewer)
  const mine = viewer === (index % 2 === 0 ? 'w' : 'b')
  const flipped = viewer === 'b'
  const line = [...moves.slice(0, index), best].join(' ')
  const asked = `${start ?? ''}|${moves.join(' ')}|${best}`
  const [lines, setLines] = useState(() => found.get(asked))
  const [error, setError] = useState<string | null>(null)
  /** The half-move of a line shown on the board, or null while it shows the game. */
  const [step, setStep] = useState<{ side: Side; ply: number } | null>(null)

  useEffect(() => {
    if (!open || lines) return
    const engine = createStockfish()
    const stop = new AbortController()
    setError(null)
    const search = async (): Promise<Lines> => {
      const preferred = line.split(' ')
      // The same full-strength, same-depth search that judged the move played.
      const afterBest = await evaluatePosition(engine, preferred, stop.signal, start)
      return {
        after: await settleLine(engine, moves, after, stop.signal, start),
        afterBest: await settleLine(engine, preferred, afterBest, stop.signal, start),
      }
    }
    search().then(
      (result) => {
        found.set(asked, result)
        setLines(result)
      },
      (reason: Error) => !stop.signal.aborted && setError(reason.message),
    )
    return () => {
      stop.abort()
      engine.dispose()
    }
  }, [open, lines, asked])

  const comparison = useMemo(
    () => (lines ? compareMoves(moves, index, best, lines.after, lines.afterBest, start) : null),
    // The key on this component stands for the moves.
    [lines],
  )
  const text = useMemo(
    () => comparison && explainComparison(comparison, voice, quality),
    [comparison, voice, quality],
  )

  const shown = comparison && step ? comparison[step.side] : null
  const preview = useMemo((): Preview | null => {
    if (!open) return null
    const before = replay(moves.slice(0, index), start)
    if (!shown || !step) {
      const arrow = (uci: string, color: string): Arrow => {
        const { from, to } = fromUci(uci)
        return { startSquare: from, endSquare: to, color }
      }
      return {
        fen: before.fen(),
        arrows: [arrow(moves[index], '#c0504d'), arrow(best, '#2f8f5b')],
        note: `Before the move. Red: ${mine ? 'your move' : 'the move played'}. Green: the computer's choice.`,
      }
    }
    const chess = replay([...moves.slice(0, index), ...shown.uci.slice(0, step.ply)], start)
    return { fen: chess.fen(), ...(step.ply > 0 && fromUci(shown.uci[step.ply - 1])) }
  }, [open, shown, step])

  useEffect(() => {
    onPreview(preview)
  }, [preview, onPreview])
  useEffect(() => () => onPreview(null), [onPreview])

  const move = (by: number) => {
    if (step && shown) setStep({ ...step, ply: Math.min(Math.max(step.ply + by, 0), shown.uci.length) })
  }
  useKeys(
    { ArrowLeft: () => move(-1), ArrowRight: () => move(1), Escape: () => setStep(null) },
    keys && step !== null,
  )

  const toggle = () => {
    if (!open) onOpen?.()
    onToggle(!open)
    setStep(null)
  }

  const request = useMemo((): CompareRequest | null => {
    if (!comparison || !text) return null
    const { fen, mine: played, best: preferred, mover } = comparison
    const { style } = voice
    const move = (san: string) => stripTags(sayMove(fen, san, voice))
    const line = (sans: string[]) => steps(fen, sans, voice).map((step) => stripTags(
      style === 'plain' ? `${step.who}: ${step.move}` : step.move,
    ))
    return {
      style,
      side: mover === 'w' ? 'White' : 'Black',
      mine,
      moveNumber: Math.floor((index + offset) / 2) + 1,
      played: move(played.san[0]),
      best: move(preferred.san[0]),
      playedLine: line(played.san),
      bestLine: line(preferred.san),
      verdict: stripTags(`${text.verdict} ${text.chances}`),
      reason: stripTags(text.reason),
      downside: text.downside && stripTags(text.downside),
      differences: [...text.key, ...text.details].map(stripTags),
    }
  }, [comparison, text, voice])

  const known = useMemo(() => {
    if (!comparison || !text) return []
    const lines = [comparison.mine.san, comparison.best.san].flatMap((sans) => steps(comparison.fen, sans, voice))
    const said = [text.better, text.reason, text.downside ?? '', ...text.key, ...text.details]
    return tagsIn([...said, ...lines.map((step) => step.move)])
  }, [comparison, text, voice])

  const askAi = <AskAi key={JSON.stringify(request)} request={request} compare known={known} />
  const sentences = (told: string[]) => (
    <ul className="reasons">
      {told.map((sentence) => (
        <li key={sentence}>
          <Rich text={sentence} flipped={flipped} />
        </li>
      ))}
    </ul>
  )

  /** The moves of the shown line up to the position on the board. */
  const sofar = comparison && shown && step ? steps(comparison.fen, shown.san.slice(0, step.ply), voice) : []

  return (
    <>
      <div className="row summary-row">
        {!open && (
          <p className="line">
            <Rich text={summary} flipped={flipped} />
          </p>
        )}
        <button onClick={toggle} aria-expanded={open}>
          {open ? 'Hide comparison' : 'Why this move?'}
        </button>
      </div>
      {open && (
        <div className="why">
          {error && <p className="line error">{error}</p>}
          {!error && !comparison && <p className="hint">Comparing the two moves…</p>}
          {comparison && text && (
            <>
              <p className="line">
                <strong>{text.verdict}</strong>
              </p>
              {[text.better, text.reason, text.tip].map((told) => (
                <p className="line" key={told}>
                  <Rich text={told} flipped={flipped} />
                </p>
              ))}
              {text.unsure && askAi}
              <details>
                <summary>Show details</summary>
                <p className="line">{text.chances}</p>
                {text.downside && <p className="line">{text.downside}</p>}
                {text.key.length > 0 && sentences(text.key)}
                {text.details.length > 0 && sentences(text.details)}
                <p className="hint">{text.scope} The reason may not be the whole story.</p>
                <div className="row">
                  {(['mine', 'best'] as const).map((side) => (
                    <button key={side} aria-pressed={step?.side === side} onClick={() => setStep({ side, ply: 1 })}>
                      Try {side === 'mine' ? (mine ? 'your move' : 'the move played') : "the computer's choice"}
                    </button>
                  ))}
                </div>
                {step && shown && (
                  <>
                    <div className="row">
                      <button onClick={() => move(-1)} disabled={step.ply === 0} aria-label="One move back">
                        ◀
                      </button>
                      <button
                        onClick={() => move(1)}
                        disabled={step.ply === shown.uci.length}
                        aria-label="One move forward"
                      >
                        ▶
                      </button>
                      <button className="primary" onClick={() => setStep(null)}>
                        Show arrows
                      </button>
                    </div>
                    <div aria-live="polite">
                      {step.ply ? (
                        <Steps steps={sofar} voice={voice} />
                      ) : (
                        <p className="line">Position before the move.</p>
                      )}
                    </div>
                  </>
                )}
                {!text.unsure && askAi}
              </details>
            </>
          )}
        </div>
      )}
    </>
  )
}
