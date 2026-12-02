import { Chess } from 'chess.js'
import { gradeGame, QUALITY_NAMES, type PositionEval } from '../analysis/grade'
import { outcome, playerNames, type SavedGame } from './record'
import { fromUci, lineToSan, replay } from './rules'

const pad = (n: number) => String(n).padStart(2, '0')

const pgnDate = (time: number) => {
  const date = new Date(time)
  return `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())}`
}

/** Exports a game as PGN, commenting weak moves when analysis is available. */
export function toPgn(game: SavedGame, positions: PositionEval[] = []): string {
  const chess = new Chess()
  const { white, black } = playerNames(game)
  chess.setHeader('Event', 'Casual game')
  chess.setHeader('Site', 'Local')
  chess.setHeader('Date', pgnDate(game.createdAt))
  chess.setHeader('White', white)
  chess.setHeader('Black', black)
  chess.setHeader('Result', outcome(game))

  const grades = gradeGame(game.moves, positions)
  game.moves.forEach((move, i) => {
    chess.move(fromUci(move))
    const quality = grades[i]?.quality
    if (!quality || quality === 'best' || quality === 'good') return
    const best = positions[i].best
    const [san] = best ? lineToSan(replay(game.moves.slice(0, i)), [best]) : []
    chess.setComment(`${QUALITY_NAMES[quality]}.${san ? ` Best was ${san}.` : ''}`)
  })

  // No maxWidth: chess.js line wrapping can drop the space after a comment.
  // It can also leave out the result marker that ends a PGN game.
  const text = chess.pgn()
  return `${text}${text.endsWith(outcome(game)) ? '' : ` ${outcome(game)}`}\n`
}

export const pgnFileName = (game: SavedGame) =>
  `chess-${pgnDate(game.createdAt).replaceAll('.', '-')}-${game.id.slice(0, 8)}.pgn`
