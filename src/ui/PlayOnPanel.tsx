import { useState } from 'react'
import { ratingLabel, RATING_DEFAULT } from '../engine/levels'
import type { Players, usePlayOn } from './usePlayOn'
import { RatingHint, RatingSlider } from './RatingSlider'

type Who = 'white' | 'black' | 'engines'

interface Props {
  playOn: ReturnType<typeof usePlayOn>
  /** Called with the color the user plays, so the board can face that way. */
  onBegin: (players: Players) => void
}

/** Play on from the position against the engine, or let two engines play it out. */
export function PlayOnPanel({ playOn, onBegin }: Props) {
  const [who, setWho] = useState<Who>('white')
  const [rating, setRating] = useState(RATING_DEFAULT)
  const [white, setWhite] = useState(RATING_DEFAULT)
  const [black, setBlack] = useState(RATING_DEFAULT)
  const { players } = playOn

  const begin = () =>
    onBegin(who === 'white' ? { w: null, b: rating } : who === 'black' ? { w: rating, b: null } : { w: white, b: black })

  if (players) {
    const both = players.w !== null && players.b !== null
    return (
      <section className="card">
        <h2>Playing on from here</h2>
        <p className="line">
          {both
            ? `White ${ratingLabel(players.w!)} vs Black ${ratingLabel(players.b!)}`
            : `You play ${players.w === null ? 'White' : 'Black'} against Stockfish ${ratingLabel((players.w ?? players.b)!)}`}
        </p>
        {playOn.error && <p className="status error">{playOn.error}</p>}
        <p className="hint">
          {playOn.over
            ? 'The game is over.'
            : playOn.paused
              ? 'Paused. Moves you make are your own.'
              : playOn.thinking
                ? 'The computer is thinking…'
                : 'Your move.'}
        </p>
        <div className="row">
          {playOn.paused || playOn.error ? (
            <button className="primary" onClick={playOn.resume} disabled={playOn.over}>
              Continue
            </button>
          ) : (
            <button onClick={playOn.pause} disabled={playOn.over}>
              Pause
            </button>
          )}
          {both && (
            <button onClick={playOn.step} disabled={playOn.over || playOn.thinking}>
              One move
            </button>
          )}
          <button onClick={playOn.stop}>Stop playing</button>
        </div>
        <p className="hint">Going back or forward pauses. This is not saved as one of your games.</p>
      </section>
    )
  }

  return (
    <section className="card">
      <h2>Play on from here</h2>
      <fieldset className="stack">
        <legend>Who plays</legend>
        {(
          [
            ['white', 'I play White against the engine'],
            ['black', 'I play Black against the engine'],
            ['engines', 'Engine against engine'],
          ] as const
        ).map(([value, text]) => (
          <label key={value} className="choice">
            <input type="radio" name="playon" checked={who === value} onChange={() => setWho(value)} />
            {text}
          </label>
        ))}
      </fieldset>
      {who === 'engines' ? (
        <>
          <RatingSlider id="playon-white" label="White rating" value={white} onChange={setWhite} />
          <RatingSlider id="playon-black" label="Black rating" value={black} onChange={setBlack} />
        </>
      ) : (
        <RatingSlider id="playon-rating" label="Engine rating" value={rating} onChange={setRating} />
      )}
      <RatingHint />
      <button className="primary" onClick={begin}>
        Play on from here
      </button>
    </section>
  )
}
