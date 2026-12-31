import { useState } from 'react'
import { RATING_DEFAULT } from '../engine/levels'
import { RatingHint, RatingSlider } from './RatingSlider'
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

      <RatingSlider id="rating" label="Engine rating" value={rating} onChange={setRating} />
      <RatingHint />

      <button className="primary" onClick={start}>
        Start game
      </button>
    </section>
  )
}
