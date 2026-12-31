import { RATING_MIN, ratingLabel, UCI_ELO_MAX, UCI_ELO_MIN } from '../engine/levels'

interface Props {
  id: string
  label: string
  value: number
  onChange: (rating: number) => void
}

export function RatingSlider({ id, label, value, onChange }: Props) {
  return (
    <>
      <label htmlFor={id}>
        {label}: <strong>{ratingLabel(value)}</strong>
      </label>
      <input
        id={id}
        type="range"
        min={RATING_MIN}
        max={UCI_ELO_MAX}
        step={10}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </>
  )
}

export const RatingHint = () => (
  <p className="hint">
    Below {UCI_ELO_MIN}, Stockfish has no rating setting, so weaker play is simulated and the number is only a
    rough guide.
  </p>
)
