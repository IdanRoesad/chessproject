import { useState } from 'react'
import { RATING_DEFAULT, RATING_MIN, ratingLabel, UCI_ELO_MAX, UCI_ELO_MIN } from '../engine/levels'
import type { GameSettings } from './useEngineGame'

const COLOR_CHOICES = [
  ['w', 'White'],
  ['b', 'Black'],
  ['random', 'Random'],
] as const

export function SetupPanel({ onStart }: { onStart: (settings: GameSettings) => void }) {
  const [color, setColor] = useState<'w' | 'b' | 'random'>('w')
  const [rating, setRating] = useState(RATING_DEFAULT)

  const start = () => {
    const chosen = color === 'random' ? (Math.random() < 0.5 ? 'w' : 'b') : color
    onStart({ color: chosen, rating })
  }

  return (
    <section className="card">
      <h2>New game</h2>

      <fieldset>
        <legend>Play as</legend>
        {COLOR_CHOICES.map(([value, name]) => (
          <label key={value} className="choice">
            <input type="radio" name="color" checked={color === value} onChange={() => setColor(value)} />
            {name}
          </label>
        ))}
      </fieldset>

      <label htmlFor="rating">
        Engine rating: <strong>{ratingLabel(rating)}</strong>
      </label>
      <input
        id="rating"
        type="range"
        min={RATING_MIN}
        max={UCI_ELO_MAX}
        step={10}
        value={rating}
        onChange={(e) => setRating(Number(e.target.value))}
      />
      <p className="hint">
        Below {UCI_ELO_MIN}, Stockfish has no rating setting, so weaker play is simulated and the number is only
        a rough guide.
      </p>

      <button className="primary" onClick={start}>
        Start game
      </button>
    </section>
  )
}
