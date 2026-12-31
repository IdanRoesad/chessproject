import { Chess, DEFAULT_POSITION, type Square } from 'chess.js'

/** A piece as the board shows it: color then type, e.g. "wK" or "bP". */
export type PieceCode = string

export type Turn = 'w' | 'b'

export interface Castling {
  K: boolean
  Q: boolean
  k: boolean
  q: boolean
}

/** A position as it is set up by hand, before it is known to be legal. */
export interface Setup {
  pieces: Record<string, PieceCode>
  turn: Turn
  castling: Castling
  /** The square a pawn skipped over on the last move, if any. */
  enPassant: string | null
  halfmove: number
  fullmove: number
}

export const NO_CASTLING: Castling = { K: false, Q: false, k: false, q: false }
export const ALL_CASTLING: Castling = { K: true, Q: true, k: true, q: true }

export const START_FEN = DEFAULT_POSITION

const FILES = 'abcdefgh'
export const SQUARES: string[] = [...'87654321'].flatMap((rank) => [...FILES].map((file) => `${file}${rank}`))

const NAMES: Record<string, string> = { K: 'king', Q: 'queen', R: 'rook', B: 'bishop', N: 'knight', P: 'pawn' }
const SIDES: Record<Turn, string> = { w: 'White', b: 'Black' }

export const pieceName = (code: PieceCode) => `${code[0] === 'w' ? 'white' : 'black'} ${NAMES[code[1]]}`

export function emptySetup(): Setup {
  return { pieces: {}, turn: 'w', castling: { ...NO_CASTLING }, enPassant: null, halfmove: 0, fullmove: 1 }
}

// ----- FEN -----

/** Reads a FEN. The result may still be an illegal position: see `validate`. */
export function parseFen(text: string): { setup: Setup } | { error: string } {
  const parts = text.trim().split(/\s+/)
  if (!parts[0]) return { error: 'There is nothing to load: the FEN is empty.' }
  if (parts.length > 6) return { error: 'A FEN has at most six parts separated by spaces.' }
  const [placement, turn = 'w', rights = '-', ep = '-', half = '0', full = '1'] = parts

  const rows = placement.split('/')
  if (rows.length !== 8) return { error: `A FEN lists 8 rows of the board separated by "/", but this has ${rows.length}.` }
  const pieces: Record<string, PieceCode> = {}
  for (const [r, row] of rows.entries()) {
    let file = 0
    for (const char of row) {
      if (/[1-8]/.test(char)) file += Number(char)
      else if (/[pnbrqkPNBRQK]/.test(char)) {
        if (file > 7) return { error: `Row ${8 - r} of the FEN has more than 8 squares.` }
        pieces[`${FILES[file]}${8 - r}`] = `${char === char.toUpperCase() ? 'w' : 'b'}${char.toUpperCase()}`
        file++
      } else return { error: `"${char}" is not a piece letter or a number of empty squares.` }
    }
    if (file !== 8) return { error: `Row ${8 - r} of the FEN covers ${file} squares instead of 8.` }
  }

  if (turn !== 'w' && turn !== 'b') return { error: `The side to move must be "w" or "b", not "${turn}".` }
  if (!/^(-|[KQkq]+)$/.test(rights)) return { error: `"${rights}" is not a valid list of castling rights.` }
  if (ep !== '-' && !/^[a-h][36]$/.test(ep)) return { error: `"${ep}" is not a valid en passant square.` }
  const halfmove = Number(half)
  const fullmove = Number(full)
  if (!Number.isInteger(halfmove) || halfmove < 0) return { error: 'The half-move clock must be a number from 0 up.' }
  if (!Number.isInteger(fullmove) || fullmove < 1) return { error: 'The move number must be 1 or more.' }

  return {
    setup: {
      pieces,
      turn,
      castling: { K: rights.includes('K'), Q: rights.includes('Q'), k: rights.includes('k'), q: rights.includes('q') },
      enPassant: ep === '-' ? null : ep,
      halfmove,
      fullmove,
    },
  }
}

export function placementFen(pieces: Record<string, PieceCode>): string {
  return [...'87654321']
    .map((rank) => {
      let row = ''
      let gap = 0
      for (const file of FILES) {
        const piece = pieces[`${file}${rank}`]
        if (!piece) gap++
        else {
          if (gap) row += gap
          gap = 0
          row += piece[0] === 'w' ? piece[1] : piece[1].toLowerCase()
        }
      }
      return row + (gap || '')
    })
    .join('/')
}

export function toFen(setup: Setup): string {
  const rights = (['K', 'Q', 'k', 'q'] as const).filter((r) => setup.castling[r]).join('')
  return [
    placementFen(setup.pieces),
    setup.turn,
    rights || '-',
    setup.enPassant ?? '-',
    setup.halfmove,
    setup.fullmove,
  ].join(' ')
}

export const standardSetup = (): Setup => {
  const parsed = parseFen(START_FEN)
  if ('error' in parsed) throw new Error(parsed.error)
  return parsed.setup
}

/** The setup of a position that chess.js already holds. */
export function setupOf(chess: Chess): Setup {
  const parsed = parseFen(chess.fen())
  if ('error' in parsed) throw new Error(parsed.error)
  return parsed.setup
}

// ----- castling and en passant -----

/** The castling rights the pieces allow: king and rook still on their home squares. */
export function allowedCastling(pieces: Record<string, PieceCode>): Castling {
  const at = (square: string, code: PieceCode) => pieces[square] === code
  return {
    K: at('e1', 'wK') && at('h1', 'wR'),
    Q: at('e1', 'wK') && at('a1', 'wR'),
    k: at('e8', 'bK') && at('h8', 'bR'),
    q: at('e8', 'bK') && at('a8', 'bR'),
  }
}

/** Keeps only the rights `wanted` that the pieces allow. */
export function clampCastling(pieces: Record<string, PieceCode>, wanted: Castling): Castling {
  const allowed = allowedCastling(pieces)
  return { K: wanted.K && allowed.K, Q: wanted.Q && allowed.Q, k: wanted.k && allowed.k, q: wanted.q && allowed.q }
}

const CASTLING_TEXT: Record<keyof Castling, string> = {
  K: 'White cannot castle kingside: the king must be on e1 and a rook on h1.',
  Q: 'White cannot castle queenside: the king must be on e1 and a rook on a1.',
  k: 'Black cannot castle kingside: the king must be on e8 and a rook on h8.',
  q: 'Black cannot castle queenside: the king must be on e8 and a rook on a8.',
}

/** Why an en passant square cannot be right for this position, or null if it can. */
export function enPassantProblem(setup: Setup): string | null {
  const square = setup.enPassant
  if (!square) return null
  // After a double step by the side that is not to move, the square it skipped is on its 3rd or 6th row.
  const rank = setup.turn === 'w' ? '6' : '3'
  if (square[1] !== rank) {
    return `With ${SIDES[setup.turn]} to move, the en passant square must be on row ${rank}, not ${square}.`
  }
  const file = square[0]
  const pawnSquare = `${file}${setup.turn === 'w' ? '5' : '4'}`
  const fromSquare = `${file}${setup.turn === 'w' ? '7' : '2'}`
  const enemy = setup.turn === 'w' ? 'b' : 'w'
  if (setup.pieces[pawnSquare] !== `${enemy}P`) {
    return `The en passant square ${square} needs a ${enemy === 'w' ? 'white' : 'black'} pawn on ${pawnSquare}, which just moved two squares.`
  }
  if (setup.pieces[square] || setup.pieces[fromSquare]) {
    return `The en passant square ${square} and ${fromSquare} must be empty, since the pawn just came from there.`
  }
  return null
}

/** The squares where an en passant capture is possible, so the choice can be offered. */
export function enPassantChoices(setup: Setup): string[] {
  return [...FILES].map((file) => `${file}${setup.turn === 'w' ? '6' : '3'}`).filter(
    (square) => enPassantProblem({ ...setup, enPassant: square }) === null && canCaptureEnPassant({ ...setup, enPassant: square }),
  )
}

/** Whether a pawn of the side to move stands next to the pawn that moved two squares. */
function canCaptureEnPassant(setup: Setup): boolean {
  const square = setup.enPassant
  if (!square) return false
  const file = FILES.indexOf(square[0])
  const row = setup.turn === 'w' ? '5' : '4'
  return [file - 1, file + 1].some((f) => f >= 0 && f < 8 && setup.pieces[`${FILES[f]}${row}`] === `${setup.turn}P`)
}

// ----- validation -----

const START_COUNTS: Record<string, number> = { Q: 1, R: 2, B: 2, N: 2 }

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** The reasons a position cannot occur in a game, in plain words. Empty when it is fine. */
export function validate(setup: Setup): string[] {
  const problems: string[] = []
  const entries = Object.entries(setup.pieces)
  const count = (code: PieceCode) => entries.filter(([, piece]) => piece === code).length

  for (const color of ['w', 'b'] as const) {
    const kings = count(`${color}K`)
    if (kings === 0) problems.push(`${SIDES[color]} has no king. Each side needs exactly one.`)
    else if (kings > 1) problems.push(`${SIDES[color]} has ${kings} kings. Each side needs exactly one.`)
  }

  const [white, black] = (['w', 'b'] as const).map((c) => entries.find(([, p]) => p === `${c}K`)?.[0])
  if (white && black && count('wK') === 1 && count('bK') === 1) {
    const apart = Math.max(
      Math.abs(FILES.indexOf(white[0]) - FILES.indexOf(black[0])),
      Math.abs(Number(white[1]) - Number(black[1])),
    )
    if (apart <= 1) problems.push(`The kings on ${white} and ${black} touch. Kings can never be next to each other.`)
  }

  const badPawns = entries.filter(([square, piece]) => piece[1] === 'P' && (square[1] === '1' || square[1] === '8'))
  if (badPawns.length) {
    problems.push(
      `Pawns cannot stand on the first or last row (${badPawns.map(([square]) => square).join(', ')}): they would have become another piece.`,
    )
  }

  for (const color of ['w', 'b'] as const) {
    const side = SIDES[color]
    const total = entries.filter(([, piece]) => piece[0] === color).length
    const pawns = count(`${color}P`)
    if (pawns > 8) problems.push(`${side} has ${plural(pawns, 'pawn')}. The most possible is 8.`)
    if (total > 16) problems.push(`${side} has ${plural(total, 'piece')}. The most possible is 16.`)
    // A pawn that became another piece is a pawn fewer, so extra pieces must be paid for with missing pawns.
    const extra = Object.entries(START_COUNTS).reduce(
      (sum, [type, normal]) => sum + Math.max(0, count(`${color}${type}`) - normal),
      0,
    )
    if (pawns <= 8 && total <= 16 && pawns + extra > 8) {
      problems.push(
        `${side} has ${plural(pawns, 'pawn')} and ${plural(extra, 'extra piece')} beyond the usual set. Each extra piece must have been a pawn, so that is too many.`,
      )
    }
  }

  const rights = clampCastling(setup.pieces, setup.castling)
  for (const right of ['K', 'Q', 'k', 'q'] as const) if (setup.castling[right] && !rights[right]) problems.push(CASTLING_TEXT[right])

  const epProblem = enPassantProblem(setup)
  if (epProblem) problems.push(epProblem)

  // Whether a king is attacked can only be judged with one king on each side.
  if (count('wK') === 1 && count('bK') === 1) {
    const waiting = setup.turn === 'w' ? 'b' : 'w'
    const king = entries.find(([, piece]) => piece === `${waiting}K`)![0]
    const board = new Chess(toFen({ ...setup, castling: NO_CASTLING, enPassant: null }), { skipValidation: true })
    if (board.isAttacked(king as Square, setup.turn)) {
      problems.push(
        `The ${waiting === 'w' ? 'white' : 'black'} king on ${king} is in check, but it is ${SIDES[setup.turn]}'s turn. ` +
          `That cannot happen: ${SIDES[waiting]} would have had to answer the check. Change who moves, or move a piece.`,
      )
    }
  }

  return problems
}

/** The setup with its castling rights and en passant square made consistent with the pieces. */
export function tidy(setup: Setup): Setup {
  const castling = clampCastling(setup.pieces, setup.castling)
  const enPassant = enPassantProblem(setup) ? null : setup.enPassant
  return { ...setup, castling, enPassant }
}

/** The position as a game, or the problems that make it impossible. */
export function toChess(setup: Setup): { chess: Chess } | { problems: string[] } {
  const problems = validate(setup)
  if (problems.length) return { problems }
  try {
    return { chess: new Chess(toFen(setup)) }
  } catch (reason) {
    return { problems: [reason instanceof Error ? reason.message : 'The position could not be loaded.'] }
  }
}

/** Plain description of a position that has no continuation, or null. */
export function endOfGame(chess: Chess): string | null {
  const side = chess.turn() === 'w' ? 'White' : 'Black'
  if (chess.isCheckmate()) return `Checkmate: ${side} has no way out of check, so ${chess.turn() === 'w' ? 'Black' : 'White'} wins.`
  if (chess.isStalemate()) return `Stalemate: ${side} has no legal move but is not in check, so the game is a draw.`
  if (chess.isInsufficientMaterial()) return 'Draw: neither side has enough pieces to checkmate.'
  return null
}

// ----- PGN -----

export interface LoadedGame {
  /** The FEN the game began from: the usual position unless the PGN says otherwise. */
  start: string
  moves: string[]
}

/** Reads a pasted PGN into its starting position and moves. */
export function parsePgn(text: string): LoadedGame | { error: string } {
  if (!text.trim()) return { error: 'Paste a PGN first.' }
  const chess = new Chess()
  try {
    chess.loadPgn(text)
  } catch (reason) {
    const detail = reason instanceof Error ? reason.message.split('\n')[0] : ''
    return { error: `That PGN could not be read.${detail ? ` ${detail}` : ''}` }
  }
  const moves = chess.history({ verbose: true }).map((m) => m.lan)
  const start = chess.getHeaders().FEN ?? START_FEN
  if (!moves.length && start === START_FEN) return { error: 'That PGN has no moves.' }
  return { start, moves }
}
