import { useCallback, useEffect, useState } from 'react'
import { askAi, askComparison, cachedAnswer, cachedComparison } from '../ai/client'
import type { CompareRequest, ExplainRequest } from '../ai/types'
import { tagKnownMoves, type MoveTag } from '../explain/notation'
import { Rich } from './Rich'
import { useStoredFlag } from './useStoredFlag'

// Gives time to step past a move without spending a request on it.
const AUTO_DELAY_MS = 700

type Props = {
  /** Moves the findings name, so that the answer's moves can be highlighted too. */
  known: MoveTag[]
} & (
  | {
      request: ExplainRequest | null
      compare?: false
      /** Suspends auto-explain, for moves that are only passing by. */
      hold?: boolean
    }
  /** A comparison of two lines is only ever asked about by hand. */
  | { request: CompareRequest | null; compare: true; hold?: false }
)

/** The "Ask AI" button and its answer. Give it a new `key` when the request changes. */
export function AskAi(props: Props) {
  const { request, known, compare = false, hold = false } = props
  const [auto, setAuto] = useStoredFlag('autoExplain')
  const [text, setText] = useState(() => {
    if (props.compare) return props.request ? cachedComparison(props.request) : undefined
    return props.request ? cachedAnswer(props.request) : undefined
  })
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const ask = useCallback(() => {
    if (!request) return
    setLoading(true)
    setError(null)
    const answer = props.compare ? askComparison(props.request!) : askAi(props.request!)
    answer
      .then(setText, (reason: Error) => setError(reason.message))
      .finally(() => setLoading(false))
  }, [request])

  const wanted = auto && !compare && !hold && request !== null && !text
  useEffect(() => {
    if (!wanted) return
    const timer = setTimeout(ask, AUTO_DELAY_MS)
    return () => clearTimeout(timer)
    // The component is remounted for a new request, so the first `ask` stays correct.
  }, [wanted])

  return (
    <div className="ai">
      {text ? (
        <>
          <p className="hint">AI {compare ? 'explanation' : 'rewording'} of the findings above. It can make mistakes.</p>
          <p className="line answer">
            <Rich text={tagKnownMoves(text, known, request?.style ?? 'plain')} />
          </p>
        </>
      ) : (
        <div className="row">
          <button onClick={ask} disabled={!request || loading}>
            {loading ? 'Asking…' : 'Ask AI'}
          </button>
        </div>
      )}
      {!request && <p className="hint">Not enough was detected here for the AI to explain.</p>}
      {error && <p className="line error">{error}</p>}
      {!compare && (
        <label className="choice hint">
          <input type="checkbox" checked={auto} onChange={(e) => setAuto(e.target.checked)} />
          Auto-explain with AI
        </label>
      )}
    </div>
  )
}
