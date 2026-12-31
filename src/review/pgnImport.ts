import { Chess } from 'chess.js'
import { START_FEN } from '../setup/position'

export interface GameHeaders {
  white: string
  black: string
  result: string
  /** As written in the PGN, e.g. "2026.12.24". Empty when unknown. */
  date: string
  event: string
}

export interface ImportedGame {
  headers: GameHeaders
  /** FEN the game began from. */
  start: string
  moves: string[]
  pgn: string
}

/** One game found in the text: either read, or the reason it could not be. */
export type ParsedGame = { number: number; title: string } & ({ game: ImportedGame } | { error: string })

const RESULT = /^(1-0|0-1|1\/2-1\/2|\*)(?=\s|$)/

/** Cuts a file holding several games into one piece of text per game. */
export function splitGames(text: string): string[] {
  const clean = text
    .replace(/^﻿/, '')
    .replace(/\r\n?/g, '\n')
    // Lines starting with % are not part of the game.
    .replace(/^%.*$/gm, '')

  const games: string[] = []
  let from = 0
  let moves = false // whether the current piece has any move text
  let ended = false // whether it has reached its result
  let comment = false
  const cut = (at: number) => {
    games.push(clean.slice(from, at))
    from = at
    moves = ended = comment = false
  }

  for (let i = 0; i < clean.length; i++) {
    const char = clean[i]
    const lineStart = i === 0 || clean[i - 1] === '\n'
    // A new game's first tag ends the one before, even after a comment that was never closed.
    if (comment) {
      if (char === '}') comment = false
      else if (lineStart && clean.startsWith('[Event ', i)) cut(i)
      else continue
      if (char === '}') continue
    }
    if (/\s/.test(char)) continue
    if (char === '[' && lineStart) {
      if (moves) cut(i)
      const end = clean.indexOf('\n', i)
      i = end < 0 ? clean.length : end
      continue
    }
    if (ended) cut(i)
    moves = true
    if (char === '{') comment = true
    else if (char === ';') {
      const end = clean.indexOf('\n', i)
      i = end < 0 ? clean.length : end
    } else if ((i === from || /[\s})]/.test(clean[i - 1])) && RESULT.test(clean.slice(i, i + 8))) {
      const found = RESULT.exec(clean.slice(i, i + 8))![1]
      ended = true
      i += found.length - 1
    }
  }
  games.push(clean.slice(from))
  return games.map((g) => g.trim()).filter(Boolean)
}

const known = (value: string | null | undefined) => (value && !/^[?.\s-]*$/.test(value) ? value : '')

function tag(pgn: string, name: string): string {
  return known(new RegExp(`^\\s*\\[${name}\\s+"((?:[^"\\\\]|\\\\.)*)"`, 'm').exec(pgn)?.[1])
}

/** Says where in the game's text a problem lies, in terms the reader can find. */
function explainError(reason: unknown, pgn: string): string {
  const message = reason instanceof Error ? reason.message : String(reason)
  const move = /Invalid move in PGN: (\S+)/.exec(message)?.[1]
  if (move) {
    const before = pgn.replace(/^\[.*$/gm, '').split(move)[0]
    const number = [...before.matchAll(/(\d+)\s*\./g)].at(-1)?.[1]
    return `"${move}" is not a legal move${number ? ` (around move ${number})` : ''}. Check that move in the PGN.`
  }
  if (/FEN/i.test(message)) return `The starting position (FEN) is not valid. ${message}`
  const offset = (reason as { location?: { start?: { offset?: number } } } | null)?.location?.start?.offset
  if (offset !== undefined) {
    const near = pgn.slice(offset, offset + 25).split('\n')[0]
    const line = pgn.slice(0, offset).split('\n').length
    return near.startsWith('{')
      ? `A comment starting with "{" on line ${line} of this game is never closed with "}".`
      : `The text could not be read at line ${line} of this game, near "${near}".`
  }
  return `This game could not be read. ${message}`
}

function parseGame(pgn: string, number: number): ParsedGame {
  const headers: GameHeaders = {
    white: tag(pgn, 'White'),
    black: tag(pgn, 'Black'),
    result: tag(pgn, 'Result'),
    date: tag(pgn, 'Date'),
    event: tag(pgn, 'Event'),
  }
  const title = [
    `${headers.white || 'Unknown'} vs ${headers.black || 'Unknown'}`,
    headers.result === '*' ? 'unfinished' : headers.result,
    headers.date.replace(/\.\?\?/g, ''),
  ]
    .filter(Boolean)
    .join(' · ')
  const fail = (error: string): ParsedGame => ({ number, title, error })

  const variant = tag(pgn, 'Variant')
  if (variant && !/^(standard|chess|from position)$/i.test(variant)) {
    return fail(`This is a ${variant} game. Only standard chess can be reviewed.`)
  }

  const chess = new Chess()
  try {
    // Some sites write castling with zeros.
    chess.loadPgn(pgn.replace(/(?<![\w-])0-0-0(?![\w-])/g, 'O-O-O').replace(/(?<![\w-])0-0(?![\w-])/g, 'O-O'))
  } catch (reason) {
    return fail(explainError(reason, pgn))
  }
  const moves = chess.history({ verbose: true }).map((m) => m.lan)
  if (!moves.length) return fail('This game has no moves to review.')
  headers.result ||= /(1-0|0-1|1\/2-1\/2)$/.exec(pgn)?.[1] ?? ''
  const start = chess.getHeaders().FEN ?? START_FEN
  return { number, title, game: { headers, start, moves, pgn } }
}

/** Reads every game in the text. */
export function readPgn(text: string): { games: ParsedGame[] } | { error: string } {
  if (!text.trim()) return { error: 'Paste a PGN or choose a .pgn file first.' }
  if (text.includes('\u0000')) return { error: 'That file is not a text file, so it cannot be a PGN.' }
  const pieces = splitGames(text)
  if (!pieces.length) return { error: 'No game was found in that text.' }
  return { games: pieces.map((pgn, i) => parseGame(pgn, i + 1)) }
}
