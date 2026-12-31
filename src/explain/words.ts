import type { Color, PieceSymbol } from 'chess.js'
import type { Placed } from '../facts/board'
import type { Tactic } from '../facts/tactics'

export const PIECES: Record<PieceSymbol, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
}

export const COLORS: Record<Color, string> = { w: 'White', b: 'Black' }

export const at = (piece: Placed) => `${PIECES[piece.type]} on ${piece.square}`

export const list = (items: string[]) =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`

/** What a fork, pin or skewer is, said in the sentence that uses the word. */
export function tacticText(tactic: Tactic): string {
  if (tactic.type === 'fork') return `forks (attacks at once) the ${list(tactic.targets.map(at))}`
  const front = `the ${at(tactic.front)}`
  const back = `the ${at(tactic.back)}`
  return tactic.type === 'pin'
    ? `pins ${front}: if it moves, ${back} behind it can be taken`
    : `skewers ${front}: when it moves, ${back} behind it can be taken`
}
