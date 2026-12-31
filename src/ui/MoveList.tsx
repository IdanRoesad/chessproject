import { Chess, type Color } from 'chess.js'
import { useEffect, useMemo, useRef } from 'react'
import type { Quality } from '../analysis/grade'
import { qualityName, qualitySymbol, sayMove } from '../explain/notation'
import { Rich } from './Rich'
import { useVoice } from './useStyle'

interface Props {
  /** Moves in standard notation, as the game records them. */
  moves: string[]
  /** The user's color, if the user is playing. */
  viewer?: Color
  /** Quality per move, as far as analysis has got. */
  qualities?: Quality[]
  /** Number of moves shown on the board; defaults to all of them. */
  ply?: number
  onSelect?: (ply: number) => void
  /** FEN the game began from, when not the usual position. */
  start?: string
  /** A mark per move, used in place of `qualities`. */
  marks?: ({ icon: string; name: string; color: string } | undefined)[]
}

export function MoveList({ moves, viewer, qualities = [], ply = moves.length, onSelect, start, marks }: Props) {
  const list = useRef<HTMLOListElement>(null)
  const voice = useVoice(viewer)
  // A game that begins with Black to move leaves White's first cell empty.
  const [, turn, , , , fullmove = '1'] = (start ?? new Chess().fen()).split(' ')
  const skip = turn === 'b' ? 1 : 0

  const written = useMemo(() => {
    const chess = new Chess(start)
    return moves.map((san) => {
      const said = sayMove(chess.fen(), san, voice, { capital: true })
      chess.move(san)
      return said
    })
    // `moves` may be a new array with the same content on every render.
  }, [moves.join(' '), voice, start])

  // Scroll only the list, never the page, to keep the current move visible.
  useEffect(() => {
    const box = list.current
    const row = box?.children[Math.max(0, Math.ceil((ply + skip) / 2) - 1)] as HTMLElement | undefined
    if (!box || !row) return
    const top = row.offsetTop - box.offsetTop
    if (top < box.scrollTop) box.scrollTop = top
    else if (top + row.offsetHeight > box.scrollTop + box.clientHeight) {
      box.scrollTop = top + row.offsetHeight - box.clientHeight
    }
  }, [ply, moves.length, voice])

  const cell = (i: number) => {
    if (i < 0 || i >= written.length) return <span />
    const quality = marks ? undefined : qualities[i]
    const mark = marks?.[i]
    const content = (
      <>
        <Rich text={written[i]} passive={Boolean(onSelect)} />
        {mark && (
          <span className="mark" style={{ color: mark.color }} title={mark.name}>
            {mark.icon}
          </span>
        )}
        {quality && (
          <span className={`mark ${quality}`} title={qualityName(quality, voice.style)}>
            {qualitySymbol(quality, voice.style)}
          </span>
        )}
      </>
    )
    if (!onSelect) return <span>{content}</span>
    return (
      <button className={i === ply - 1 ? 'move current' : 'move'} onClick={() => onSelect(i + 1)}>
        {content}
      </button>
    )
  }

  const rows = []
  for (let i = -skip; i < written.length; i += 2) {
    rows.push(
      <li key={i}>
        <span className="number">{Number(fullmove) + (i + skip) / 2}.</span>
        {cell(i)}
        {cell(i + 1)}
      </li>,
    )
  }

  const heading = (color: Color) =>
    viewer === undefined ? (color === 'w' ? 'White' : 'Black') : color === viewer ? 'You' : 'Opponent'

  return (
    <>
      <div className="moves-head">
        <span />
        <span>{heading('w')}</span>
        <span>{heading('b')}</span>
      </div>
      <ol className={`moves ${voice.style}`} ref={list}>
        {rows}
      </ol>
    </>
  )
}
