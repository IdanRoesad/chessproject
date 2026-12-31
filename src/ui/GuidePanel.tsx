import type { Color } from 'chess.js'
import { replay } from '../game/rules'
import { ExplanationView } from './ExplanationView'
import { QualityLine } from './QualityLine'
import { MoveName } from './Rich'
import { useVoice } from './useStyle'
import type { Guide } from './useGuide'
import type { Preview } from './WhyThisMove'

interface Props {
  guide: Guide
  /** The moves of the game in UCI form. */
  moves: string[]
  onPreview: (preview: Preview | null) => void
  /** False while another screen is shown. */
  active: boolean
  /** Moves in standard notation. */
  sans: string[]
  /** The user's color. */
  color?: Color
  enabled: boolean
  onToggle: (enabled: boolean) => void
}

export function GuidePanel({ guide, moves, sans, color, enabled, onToggle, onPreview, active }: Props) {
  const { index, result, error } = guide
  const voice = useVoice(color)
  return (
    <section className="card">
      <label className="choice">
        <input type="checkbox" checked={enabled} onChange={(e) => onToggle(e.target.checked)} />
        <strong>Guide: explain my moves</strong>
      </label>
      {enabled && index < 0 && <p className="hint">Make a move to get feedback on it.</p>}
      {enabled && index >= 0 && (
        <div className="guide" aria-live="polite">
          <h2>
            <MoveName index={index} fen={replay(moves.slice(0, index)).fen()} san={sans[index]} voice={voice} />
          </h2>
          {error && <p className="line error">{error}</p>}
          {!error && !result && <p className="hint">Analyzing…</p>}
          {result && (
            <>
              <QualityLine grade={result.grade} whose="Your" />
              <ExplanationView
                facts={result.facts}
                index={index}
                viewer={color}
                why={
                  result.before.best
                    ? {
                        moves: moves.slice(0, index + 1),
                        best: result.before.best,
                        after: result.after,
                        onPreview,
                        keys: active,
                      }
                    : null
                }
              />
            </>
          )}
        </div>
      )}
    </section>
  )
}
