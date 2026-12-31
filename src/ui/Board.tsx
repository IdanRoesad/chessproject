import { useEffect, type ComponentProps, type CSSProperties } from 'react'
import { Chessboard } from 'react-chessboard'
import { clearHighlight, useHighlight } from './highlight'

type Options = NonNullable<ComponentProps<typeof Chessboard>['options']>

const FILES = [...'abcdefgh']
const RANKS = [...'87654321']
const COLOR = 'rgba(37, 99, 235, 0.85)'

/**
 * The chessboard with letters and numbers around its edges. A move pointed at in
 * the text is shown with its two squares and an arrow.
 */
export function Board({ options }: { options: Options }) {
  const mark = useHighlight()
  // A highlight belongs to the position it was chosen in.
  useEffect(clearHighlight, [options.position])

  let { position, squareStyles = {}, arrows = [], boardOrientation = 'white' } = options
  if (mark) {
    if (mark.fen) {
      position = mark.fen
      squareStyles = {}
      arrows = []
      if (mark.flipped !== undefined) boardOrientation = mark.flipped ? 'black' : 'white'
    }
    const lit: CSSProperties = { background: 'rgba(37, 99, 235, 0.4)', boxShadow: `inset 0 0 0 3px ${COLOR}` }
    squareStyles = { ...squareStyles, [mark.from]: lit, [mark.to]: lit }
    arrows = [
      ...arrows.filter((a) => a.startSquare !== mark.from || a.endSquare !== mark.to),
      { startSquare: mark.from, endSquare: mark.to, color: COLOR },
    ]
  }

  const white = boardOrientation === 'white'
  const files = white ? FILES : [...FILES].reverse()
  const ranks = white ? RANKS : [...RANKS].reverse()

  return (
    <div className="framed">
      <div className="ranks" aria-hidden="true">
        {ranks.map((rank) => (
          <span key={rank}>{rank}</span>
        ))}
      </div>
      <Chessboard
        options={{
          ...options,
          position,
          squareStyles,
          arrows,
          boardOrientation,
          // The labels around the board replace the small ones inside it.
          showNotation: false,
          allowDragging: options.allowDragging && !mark?.fen,
        }}
      />
      <div className="files" aria-hidden="true">
        {files.map((file) => (
          <span key={file}>{file}</span>
        ))}
      </div>
    </div>
  )
}
