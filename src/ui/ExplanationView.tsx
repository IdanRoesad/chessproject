import type { Color } from 'chess.js'
import { useMemo, useState, type ReactNode } from 'react'
import { explainRequest } from '../ai/request'
import { tagsIn } from '../explain/notation'
import { explain, type Reason } from '../explain/templates'
import type { MoveFacts } from '../facts/moveFacts'
import { AskAi } from './AskAi'
import { Rich, Steps } from './Rich'
import { useVoice } from './useStyle'
import { WhyThisMove, type WhyProps } from './WhyThisMove'

/** Reasons shown straight away; the rest are under "More detail". */
const SHOWN = 2

interface Props {
  facts: MoveFacts
  index: number
  /** The user's color, if the user is playing. */
  viewer?: Color
  /** Said when a move that was not weak has no detected reason. */
  noReason?: string
  /** Suspends auto-explain. */
  holdAi?: boolean
  /** What "Why this move?" needs, when the computer preferred another move. */
  why?: WhyProps | null
  /** Extra controls shown under what to do next. */
  children?: ReactNode
}

/** What happened, why it matters and what to do next, with the option to have AI reword it. */
export function ExplanationView({ facts, index, viewer, noReason, holdAi, why, children }: Props) {
  const voice = useVoice(viewer)
  const mine = viewer === facts.mover
  const explanation = useMemo(() => explain(facts, voice), [facts, voice])
  const request = useMemo(
    () => explainRequest(facts, explanation, index, mine, voice.style),
    [facts, explanation, index, mine, voice],
  )
  const { summary, reasons, notes, objective, bestSteps, replySteps } = explanation
  const flipped = viewer === 'b'
  const compared = why && facts.quality !== 'best' && facts.best !== facts.played ? why : null
  const asked = compared?.moves.join(' ') ?? ''
  // The comparison replaces everything else here. It starts closed for each move.
  const [openFor, setOpenFor] = useState<string | null>(null)
  if (openFor !== null && openFor !== asked) setOpenFor(null)
  const comparing = compared !== null && openFor === asked
  // A reason that lists its moves already shows what may happen after the move.
  const showReply = facts.best !== facts.played && replySteps.length > 0 && !reasons.some((r) => r.steps)
  const hasMore = reasons.length > SHOWN || notes.length > 0 || bestSteps.length > 0 || showReply
  const known = useMemo(
    () =>
      tagsIn([
        summary,
        objective ?? '',
        ...notes,
        ...reasons.flatMap((r) => [r.text, ...(r.steps ?? []).map((s) => s.move)]),
        ...[...bestSteps, ...replySteps].map((s) => s.move),
      ]),
    [explanation],
  )

  const listed = (found: Reason[]) => (
    <ul className="reasons">
      {found.map((reason) => (
        <li key={reason.text}>
          <Rich text={reason.text} flipped={flipped} />
          {reason.steps && <Steps steps={reason.steps} voice={voice} />}
        </li>
      ))}
    </ul>
  )

  const comparisonView = compared && (
    <WhyThisMove
      key={asked}
      {...compared}
      viewer={viewer}
      summary={summary}
      quality={facts.quality}
      open={comparing}
      onToggle={(open) => setOpenFor(open ? asked : null)}
    />
  )
  // Kept in the same place in both views, so that opening it does not start it again.
  return (
    <>
      {!comparing && <h3>What happened</h3>}
      {comparisonView || (
        <p className="line">
          <Rich text={summary} flipped={flipped} />
        </p>
      )}
      {!comparing && (
        <>
      {(reasons.length > 0 || noReason) && (
        <>
          <h3>Why it matters</h3>
          {reasons.length ? listed(reasons.slice(0, SHOWN)) : <p className="line">{noReason}</p>}
        </>
      )}
      {objective && (
        <>
          <h3>What to do next</h3>
          <p className="line">
            <Rich text={objective} flipped={flipped} />
          </p>
        </>
      )}
      {children}
      {hasMore && (
        <details>
          <summary>More detail</summary>
          <div className="more">
            {reasons.length > SHOWN && listed(reasons.slice(SHOWN))}
            {notes.length > 0 && (
              <>
                <p className="hint">Also different (not necessarily the cause):</p>
                <ul className="reasons">
                  {notes.map((note) => (
                    <li key={note}>
                      <Rich text={note} flipped={flipped} />
                    </li>
                  ))}
                </ul>
              </>
            )}
            {bestSteps.length > 0 && (
              <>
                <p className="hint">
                  {facts.best === facts.played ? 'What may happen next:' : "With the computer's choice, this may happen:"}
                </p>
                <Steps steps={bestSteps} voice={voice} />
              </>
            )}
            {showReply && (
              <>
                <p className="hint">After the move played, this may happen:</p>
                <Steps steps={replySteps} voice={voice} />
              </>
            )}
          </div>
        </details>
      )}
      <AskAi key={JSON.stringify(request)} request={request} hold={holdAi} known={known} />
        </>
      )}
    </>
  )
}
