import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js'
import { fromUci } from '../game/rules'
import { balance, exchangeGain, hangingPieces, other, pieces, VALUE, type Placed } from './board'

/** Half-moves after a calm position that must also be free of captures and checks. */
const CALM_AFTER = 2
/** The material must stay the same for this many half-moves to count as decided, */
const HOLD = 8
/** of which at least this many must be there to look at. */
const LOOKAHEAD = 6
/** Expected moves further ahead than this are too speculative to judge by. */
export const MAX_PLIES = 24
/** How much further to look for a position with nothing left to be taken. */
const THREAT_REACH = 4

/** Plays out the exchange on the square of the last move, if the line stops inside one. */
function finishExchange(chess: Chess, last: Move | undefined) {
  if (!last?.captured) return
  const square = last.to
  for (let gain = exchangeGain(chess, square); gain > 0; gain = exchangeGain(chess, square)) {
    const capture = chess.moves({ verbose: true }).find((move) => {
      if (move.to !== square || !move.captured) return false
      const promotion = move.promotion ? VALUE[move.promotion] - VALUE.p : 0
      chess.move(move)
      const won = VALUE[move.captured] + promotion - exchangeGain(chess, square)
      chess.undo()
      return won === gain
    })
    if (!capture) return
    chess.move(capture)
  }
}

/** The position at the end of a line, with any exchange there completed. */
function endOf(start: Chess, line: string[]): Chess {
  const chess = new Chess(start.fen())
  let last: Move | undefined
  for (const uci of line) last = chess.move(fromUci(uci))
  finishExchange(chess, last)
  return chess
}

/** Material of `color` minus the other side's once the line is over. */
export const settledBalance = (start: Chess, line: string[], color: Color) => balance(endOf(start, line), color)

/** Extra pieces of each side, e.g. `{ mine: ['p'], theirs: [] }` when a pawn up. */
export interface Imbalance {
  mine: PieceSymbol[]
  theirs: PieceSymbol[]
}

/** Who has which extra pieces at the end of a line. */
export const imbalance = (start: Chess, line: string[], color: Color) => extraPieces(endOf(start, line), color)

/** Who has which extra pieces in a position as it stands. */
export function extraPieces(chess: Chess, color: Color): Imbalance {
  const extra: Imbalance = { mine: [], theirs: [] }
  for (const type of ['q', 'r', 'b', 'n', 'p'] as const) {
    const count = (side: Color) => pieces(chess, side).filter((p) => p.type === type).length
    const net = count(color) - count(other(color))
    for (let i = 0; i < Math.abs(net); i++) (net > 0 ? extra.mine : extra.theirs).push(type)
  }
  return extra
}

/**
 * How far to follow an expected line: until captures and checks are over, the
 * material stays as it is for a while, and preferably nothing is left to be taken.
 * `settled` is false when the line runs out, or gets too long, first. `atLeast` follows it further
 * where it can, so that two lines can be compared about equally far along.
 */
export function settle(start: Chess, line: string[], atLeast = 0): { plies: number; settled: boolean } {
  const chess = new Chess(start.fen())
  const color = start.turn()
  const found = line.map((uci) => {
    const move = chess.move(fromUci(uci))
    return {
      captured: Boolean(move.captured),
      forcing: Boolean(move.captured || move.promotion) || chess.inCheck(),
      balance: balance(chess, color),
      fen: chess.fen(),
    }
  })
  if (chess.isGameOver()) return { plies: line.length, settled: true }

  const before = balance(start, color)

  const calm = (n: number) =>
    n + CALM_AFTER <= line.length && found.slice(n - 1, n + CALM_AFTER).every((p) => !p.forcing)
  /** Whether the material at `n` stays that way through the calm positions that follow. */
  const holds = (n: number) => {
    // Without enough later moves, material still to be won back would go unseen.
    if (n + LOOKAHEAD > line.length) return false
    // Material that is gone here but comes back later in the line is not gone.
    const gone = found[n - 1].balance - before
    for (let m = n + 1; gone && m <= line.length; m++) {
      if (!found[m]?.captured && (found[m - 1].balance - before) * gone <= 0) return false
    }
    for (let m = n + 1; m <= Math.min(n + HOLD, line.length); m++) {
      if (calm(m) && found[m - 1].balance !== found[n - 1].balance) return false
    }
    return true
  }

  const lengths: number[] = []
  for (let n = 2; n <= Math.min(line.length, MAX_PLIES); n++) {
    if (!calm(n)) continue
    // Going further only for the other line's sake must not change the material.
    if (lengths.length ? found[n - 1].balance !== found[lengths[0] - 1].balance : !holds(n)) {
      if (lengths.length) break
      continue
    }
    lengths.push(n)
  }
  if (!lengths.length) return { plies: Math.min(line.length, MAX_PLIES), settled: false }

  const far = lengths.filter((n) => n >= atLeast)
  const usable = far.length ? far : lengths.slice(-1)
  const quiet = usable
    .filter((n) => n <= usable[0] + THREAT_REACH)
    .find((n) => {
      const position = new Chess(found[n - 1].fen)
      return !hangingPieces(position, 'w').length && !hangingPieces(position, 'b').length
    })
  return { plies: quiet ?? usable[0], settled: true }
}

/** What becomes of a threatened piece along a line. */
export interface Outcome {
  /** The piece as it stood when threatened. */
  piece: Placed
  /** Index in the line of the first move after the threat, if the line goes on. */
  next: number | null
  /** Index of the move that takes the piece, if it is taken. */
  taken: number | null
  /** The piece is taken and its owner ends up behind. */
  lost: boolean
  /** It cannot be moved to safety, so it has to be traded for this. */
  forced: Placed | null
}

/** Whether the piece on `square` has a move that does not lose material. Its owner is to move. */
function canRetreat(chess: Chess, square: Square): boolean {
  return chess.moves({ square, verbose: true }).some((move) => {
    if (move.captured) return false
    chess.move(move)
    const safe = exchangeGain(chess, move.to) === 0
    chess.undo()
    return safe
  })
}

/** Follows `piece` from the half-move `from` of the line to its end. */
export function outcomeFor(start: Chess, line: string[], piece: Placed, from: number): Outcome {
  const chess = new Chess(start.fen())
  for (const uci of line.slice(0, from)) chess.move(fromUci(uci))
  const owner = chess.get(piece.square)!.color
  const next = from < line.length ? from : null
  const outcome: Outcome = { piece, next, taken: null, lost: false, forced: null }
  const trapped = chess.turn() === owner && !chess.inCheck() && !canRetreat(chess, piece.square)

  let square = piece.square
  for (let i = from; i < line.length; i++) {
    const move = chess.move(fromUci(line[i]))
    if (move.color === owner && move.from === square) {
      square = move.to
      // The only way out was to take something, and then be taken in return.
      if (i === from && trapped && move.captured && VALUE[move.captured] >= VALUE.n) {
        if (line[i + 1] && fromUci(line[i + 1]).to === square) outcome.forced = { type: move.captured, square }
      }
    } else if (move.color !== owner && move.to === square) {
      outcome.taken = i
      break
    }
  }
  outcome.lost = outcome.taken !== null && settledBalance(start, line, owner) < balance(start, owner)
  return outcome
}
