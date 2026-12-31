import { Chess, type Color, type Move, type Square } from 'chess.js'
import type { PositionEval } from '../analysis/grade'
import { MATE_SCORE } from '../engine/uciParse'
import { fromUci, gameResult } from '../game/rules'
import { exchangeGain, hangingPieces, other, pieces, VALUE, type Placed } from './board'
import {
  canStillCastle,
  developsPiece,
  isCastle,
  isOpening,
  passedPawns,
  undeveloped,
} from './positional'
import { tacticsFrom, type Tactic } from './tactics'

/** The one most urgent aim. `reply` is the opponent's expected move, when there is one. */
export type Objective =
  /** The opponent has a forced mate, starting with `reply`. */
  | { kind: 'mate'; reply: string; mateIn: number }
  /** A piece can be won as things stand. `reply` takes it, if that is what is expected. */
  | { kind: 'rescue'; piece: Placed; reply?: string; takes: boolean }
  /** The expected reply forks, pins or skewers. */
  | { kind: 'tactic'; reply: string; tactic: Tactic }
  /** The expected reply attacks a piece, which then needs looking after. */
  | { kind: 'defend'; reply: string; piece: Placed; attacks: boolean }
  /** The expected reply takes something that can be taken back. */
  | { kind: 'recapture'; reply: string; square: Square }
  /** After the expected reply, this piece of the opponent can be won. */
  | { kind: 'target'; piece: Placed; reply?: string }
  | { kind: 'develop'; piece: Placed; reply?: string }
  | { kind: 'castle'; reply?: string }
  | { kind: 'endgame'; passed: Square[]; reply?: string }
  | { kind: 'none'; reply?: string }

const placed = ({ square, type }: Placed): Placed => ({ square, type })

/** A single opening goal: what the engine's line does first, else castle, else one piece. */
function openingGoal(chess: Chess, color: Color, line: string[], reply?: string): Objective | null {
  const waiting = undeveloped(chess, color)
  const castle = canStillCastle(chess, color)
  if (!waiting.length && !castle) return null

  // Follow the engine's line for the first of these two things it does.
  const copy = new Chess(chess.fen())
  for (const uci of line) {
    const move = copy.move(fromUci(uci))
    if (move.color !== color) continue
    if (isCastle(move)) return { kind: 'castle', reply }
    const piece = developsPiece(move) && waiting.find((p) => p.square === move.from)
    if (piece) return { kind: 'develop', piece, reply }
  }

  if (castle && canCastleNow(chess, color, line)) return { kind: 'castle', reply }
  const next = waiting.find((p) => p.type === 'n') ?? waiting[0]
  return next ? { kind: 'develop', piece: next, reply } : { kind: 'castle', reply }
}

/** Whether castling is legal for `color` once the expected reply has been played. */
function canCastleNow(chess: Chess, color: Color, line: string[]): boolean {
  const copy = new Chess(chess.fen())
  if (copy.turn() !== color && line[0]) copy.move(fromUci(line[0]))
  return copy.turn() === color && copy.moves({ verbose: true }).some(isCastle)
}

/**
 * The most pressing aim for `color` in the position after its move `last`.
 * `after` is the full-strength evaluation of that position, opponent to move.
 */
export function objectiveFor(chess: Chess, color: Color, last: Move, after: PositionEval): Objective | null {
  if (gameResult(chess)) return null
  const enemy = other(color)
  const next = after.pv[0] ? new Chess(chess.fen()) : null
  const reply = next ? next.move(fromUci(after.pv[0])) : null

  if (reply && after.score > MATE_SCORE - 1000) {
    return { kind: 'mate', reply: reply.san, mateIn: MATE_SCORE - after.score }
  }

  // A fork or skewer costs more than whatever else may be loose.
  const tactics = reply && next && !next.isGameOver() ? tacticsFrom(next, reply.to) : []
  const forcing = tactics.find((t) => t.type !== 'pin')
  if (forcing) return { kind: 'tactic', reply: reply!.san, tactic: forcing }

  // A piece that has just taken something of equal value is not in need of rescue.
  const traded = (p: Placed) => Boolean(last.captured) && p.square === last.to && VALUE[last.captured!] >= VALUE[p.type]
  const loose = hangingPieces(chess, color).filter((p) => !traded(p))
  if (loose.length) {
    const taken = loose.find((p) => reply?.captured && reply.to === p.square)
    // The expected reply may move the piece's attacker elsewhere; the threat still stands.
    return { kind: 'rescue', piece: placed(taken ?? loose[0]), reply: reply?.san, takes: Boolean(taken) }
  }

  if (reply && next && !next.isGameOver()) {
    const [tactic] = tactics
    if (tactic) return { kind: 'tactic', reply: reply.san, tactic }

    const threatened = hangingPieces(next, color).find((p) => !traded(p))
    if (threatened) {
      const attacks = next.attackers(threatened.square, enemy).includes(reply.to)
      return { kind: 'defend', reply: reply.san, piece: placed(threatened), attacks }
    }
    if (reply.captured && exchangeGain(next, reply.to) > 0) {
      return { kind: 'recapture', reply: reply.san, square: reply.to }
    }
    const [target] = hangingPieces(next, enemy)
    if (target) return { kind: 'target', piece: placed(target), reply: reply.san }
  }

  const expected = reply?.san
  if (isOpening(chess)) {
    const goal = openingGoal(chess, color, after.pv, expected)
    if (goal) return goal
  }

  const heavy = [...pieces(chess, 'w'), ...pieces(chess, 'b')]
    .filter((p) => p.type !== 'p' && p.type !== 'k')
    .reduce((sum, p) => sum + VALUE[p.type], 0)
  if (heavy <= 13) return { kind: 'endgame', passed: passedPawns(chess, color), reply: expected }

  return { kind: 'none', reply: expected }
}
