import { useEffect, useRef } from 'react'
import { QUALITY_NAMES, QUALITY_SYMBOLS, type Quality } from '../analysis/grade'

interface Props {
  moves: string[]
  /** Quality per move, as far as analysis has got. */
  qualities?: Quality[]
  /** Number of moves shown on the board; defaults to all of them. */
  ply?: number
  onSelect?: (ply: number) => void
}

export function MoveList({ moves, qualities = [], ply = moves.length, onSelect }: Props) {
  const list = useRef<HTMLOListElement>(null)

  // Scroll only the list, never the page, to keep the current move visible.
  useEffect(() => {
    const box = list.current
    const row = box?.children[Math.max(0, Math.ceil(ply / 2) - 1)] as HTMLElement | undefined
    if (!box || !row) return
    const top = row.offsetTop - box.offsetTop
    if (top < box.scrollTop) box.scrollTop = top
    else if (top + row.offsetHeight > box.scrollTop + box.clientHeight) {
      box.scrollTop = top + row.offsetHeight - box.clientHeight
    }
  }, [ply, moves.length])

  const cell = (i: number) => {
    if (i >= moves.length) return <span />
    const quality = qualities[i]
    const content = (
      <>
        {moves[i]}
        {quality && (
          <span className={`mark ${quality}`} title={QUALITY_NAMES[quality]}>
            {QUALITY_SYMBOLS[quality]}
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
  for (let i = 0; i < moves.length; i += 2) {
    rows.push(
      <li key={i}>
        <span className="number">{i / 2 + 1}.</span>
        {cell(i)}
        {cell(i + 1)}
      </li>,
    )
  }

  return (
    <ol className="moves" ref={list}>
      {rows}
    </ol>
  )
}
