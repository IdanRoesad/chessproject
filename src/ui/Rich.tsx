import type { Color } from 'chess.js'
import { useEffect, useId } from 'react'
import { sayMove, segments, stepsText, type MoveTag, type Step, type Voice } from '../explain/notation'
import { moveLabel } from '../game/rules'
import { drop, hover, togglePin, unhover, useIsMarked, type Mark } from './highlight'

interface Options {
  /** Set inside a button: pointing highlights, and a click still belongs to the button. */
  passive?: boolean
  /** Show a previewed position from Black's side. */
  flipped?: boolean
}

function Move({ move, passive, flipped }: Options & { move: MoveTag }) {
  const owner = useId()
  const marked = useIsMarked(owner)
  const mark: Mark = { owner, from: move.squares.slice(0, 2), to: move.squares.slice(2, 4), fen: move.fen, flipped }
  useEffect(() => () => drop(owner), [owner, move.squares, move.fen])
  const toggle = () => togglePin(mark)

  return (
    <span
      className={marked ? 'said marked' : 'said'}
      onPointerEnter={(e) => e.pointerType === 'mouse' && hover(mark)}
      onPointerLeave={() => unhover(owner)}
      {...(!passive && {
        role: 'button',
        tabIndex: 0,
        title: 'Show on the board',
        onClick: toggle,
        onFocus: () => hover(mark),
        onBlur: () => unhover(owner),
        onKeyDown: (e: React.KeyboardEvent) => {
          if (e.key !== 'Enter' && e.key !== ' ') return
          e.preventDefault()
          toggle()
        },
      })}
    >
      {move.text}
    </span>
  )
}

/** A sentence whose moves can be pointed at or tapped to see them on the board. */
export function Rich({ text, ...options }: Options & { text: string }) {
  return (
    <>
      {segments(text).map((part, i) =>
        typeof part === 'string' ? part : <Move key={`${i} ${part.squares}`} move={part} {...options} />,
      )}
    </>
  )
}

/** Moves in order: numbered with who makes each, or as a short line in chess notation. */
export function Steps({ steps, voice }: { steps: Step[]; voice: Voice }) {
  const flipped = voice.viewer === 'b'
  if (!steps.length) return null
  if (voice.style === 'chess') {
    return (
      <p className="line">
        <Rich text={stepsText(steps, 'chess')} flipped={flipped} />
      </p>
    )
  }
  return (
    <ol className="steps">
      {steps.map((step, i) => (
        <li key={i}>
          {step.who}: <Rich text={step.move} flipped={flipped} />
        </li>
      ))}
    </ol>
  )
}

/** The heading naming one move of a game. */
export function MoveName({ index, fen, san, voice }: { index: number; fen: string; san: string; voice: Voice }) {
  const color: Color = index % 2 === 0 ? 'w' : 'b'
  const who = voice.viewer === undefined ? (color === 'w' ? 'White' : 'Black') : color === voice.viewer ? 'You' : 'Opponent'
  return (
    <>
      {voice.style === 'chess' ? `${moveLabel(index)} ` : `Move ${Math.floor(index / 2) + 1}, ${who}: `}
      <Rich text={sayMove(fen, san, voice, { capital: true })} />
    </>
  )
}
