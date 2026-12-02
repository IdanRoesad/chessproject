import type { PositionEval } from '../analysis/grade'
import { pgnFileName, toPgn } from '../game/pgn'
import type { SavedGame } from '../game/record'

export function downloadPgn(game: SavedGame, positions: PositionEval[]) {
  const url = URL.createObjectURL(new Blob([toPgn(game, positions)], { type: 'application/x-chess-pgn' }))
  const link = document.createElement('a')
  link.href = url
  link.download = pgnFileName(game)
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}
