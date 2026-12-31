import type { KeyboardEvent, MouseEvent } from 'react'

const WIDTH = 560
const HEIGHT = 120

interface Props {
  /** White's winning chance (0 to 100) at each position analyzed so far. */
  chances: number[]
  /** Positions the finished graph will have. */
  total: number
  /** Position shown on the board. */
  ply: number
  /** Dots on moves worth finding, by the position after them. */
  dots: { ply: number; color: string; name: string }[]
  onSelect: (ply: number) => void
}

/** White's winning chances through the game. Click to jump to a move. */
export function EvalGraph({ chances, total, ply, dots, onSelect }: Props) {
  const x = (i: number) => (total > 1 ? (i / (total - 1)) * WIDTH : 0)
  const y = (chance: number) => HEIGHT - (chance / 100) * HEIGHT
  const line = chances.map((c, i) => `${x(i)},${y(c)}`).join(' ')

  const click = (event: MouseEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    onSelect(Math.round(((event.clientX - box.left) / box.width) * (total - 1)))
  }
  const key = (event: KeyboardEvent) => {
    if (event.key === 'Enter') onSelect(ply + 1)
  }

  return (
    <svg
      className="graph"
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      role="img"
      aria-label="White's winning chances through the game"
      onClick={click}
      onKeyDown={key}
    >
      <rect width={WIDTH} height={HEIGHT} fill="#3a3d42" />
      {chances.length > 1 && (
        <polygon points={`0,${HEIGHT} ${line} ${x(chances.length - 1)},${HEIGHT}`} fill="#f4f4f2" />
      )}
      <line x1="0" x2={WIDTH} y1={HEIGHT / 2} y2={HEIGHT / 2} stroke="#888" strokeDasharray="4 4" />
      <line x1={x(ply)} x2={x(ply)} y1="0" y2={HEIGHT} stroke="#2563eb" strokeWidth="2" />
      {dots.map((dot) => (
        <circle key={dot.ply} cx={x(dot.ply)} cy={y(chances[dot.ply])} r="4.5" fill={dot.color} stroke="#fff">
          <title>{dot.name}</title>
        </circle>
      ))}
    </svg>
  )
}
