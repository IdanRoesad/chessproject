import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js'
import { isStillWinning, winChance, type PositionEval, type Quality } from '../analysis/grade'
import { MATE_SCORE } from '../engine/uciParse'
import { fromUci, lineToSan, replay } from '../game/rules'
import { exchangeGain, hangingPieces, materialSwing, other, VALUE, type Placed } from './board'
import { objectiveFor, type Objective } from './objective'
import {
  canStillCastle,
  centerControl,
  developsPiece,
  isCastle,
  isOpening,
  weakensKingShield,
} from './positional'
import { tacticsFrom, type Tactic } from './tactics'

/** Something code has checked about a move. Moves and lines are in standard notation. */
export type Fact =
  | { kind: 'allowsMate'; mateIn: number; line: string[] }
  | { kind: 'missedMate'; mateIn: number; move: string }
  | { kind: 'leavesHanging'; piece: PieceSymbol; square: Square; defended: boolean; reply: string }
  | { kind: 'allowsTactic'; reply: string; tactic: Tactic }
  | { kind: 'losesMaterial'; points: number; line: string[] }
  | { kind: 'takesHanging'; piece: PieceSymbol; square: Square; move: string }
  | { kind: 'tactic'; move: string; tactic: Tactic }
  | { kind: 'winsMaterial'; points: number; move: string; line: string[] }
  | { kind: 'castles'; move: string }
  | { kind: 'develops'; piece: PieceSymbol; move: string }
  | { kind: 'losesCastling'; move: string }
  | { kind: 'weakensShield'; move: string }
  | { kind: 'center'; move: string }
  | { kind: 'rescues'; move: string; piece: Placed; moved: boolean }
  | { kind: 'recaptures'; move: string; square: Square }
  | { kind: 'check'; move: string }
  | { kind: 'checkmates'; move: string }

export type { Objective }

export interface MoveFacts {
  /** Position before the move, for writing the moves named below. */
  fen: string
  mover: Color
  quality: Quality
  /** The mover was still clearly winning after the move. */
  stillWinning: boolean
  /** Move played and the engine's choice, in standard notation. */
  played: string
  best: string | null
  /** Reasons the move played was weak. */
  problems: Fact[]
  /** What the engine's move would have achieved. */
  missed: Fact[]
  /** What a sound move did. */
  did: Fact[]
  /** Smaller contrasts with the engine's move. These are not shown to be the cause. */
  differences: Fact[]
  /** Engine's expected line from the position before the move, and after it. */
  bestLine: string[]
  replyLine: string[]
  /** What the mover should aim for next. Null once the game is over. */
  objective: Objective | null
}

const LINE_LENGTH = 6
const isMateFor = (score: number) => score > MATE_SCORE - 1000

function play(chess: Chess, uci: string): { move: Move; after: Chess } {
  const after = new Chess(chess.fen())
  const move = after.move(fromUci(uci))
  return { move, after }
}

/** Material, mate and tactical facts in favour of making the move `uci`. */
function achievements(chess: Chess, uci: string, line: string[]): Fact[] {
  const { move, after } = play(chess, uci)
  const swing = materialSwing(chess, line, move.color)
  const facts: Fact[] = []

  if (move.captured && swing.points > 0) {
    const loose = hangingPieces(chess, other(move.color)).find((p) => p.square === move.to)
    if (loose) facts.push({ kind: 'takesHanging', piece: loose.type, square: loose.square, move: move.san })
  }
  for (const tactic of tacticsFrom(after, move.to)) {
    // A fork or skewer only matters if the engine's line profits; a pin is worth knowing either way.
    if (tactic.type === 'pin' || swing.points > 0) facts.push({ kind: 'tactic', move: move.san, tactic })
  }
  return facts
}

function positionalGains(chess: Chess, uci: string): Fact[] {
  const { move, after } = play(chess, uci)
  if (isCastle(move)) return [{ kind: 'castles', move: move.san }]
  if (!isOpening(chess)) return []
  const facts: Fact[] = []
  if (developsPiece(move)) facts.push({ kind: 'develops', piece: move.piece, move: move.san })
  if (centerControl(after, move.color) > centerControl(chess, move.color)) {
    facts.push({ kind: 'center', move: move.san })
  }
  return facts
}

/** Threatened pieces the move took care of, by moving them or otherwise. */
function rescues(chess: Chess, uci: string): Fact[] {
  const { move, after } = play(chess, uci)
  const stillLoose = new Set(hangingPieces(after, move.color).map((p) => p.square))
  return hangingPieces(chess, move.color).flatMap(({ square, type }): Fact[] => {
    const moved = square === move.from
    if (stillLoose.has(moved ? move.to : square)) return []
    return [{ kind: 'rescues', move: move.san, piece: { square, type }, moved }]
  })
}

/** What a sound move visibly does. `previous` is the opponent's last move. */
function purposes(chess: Chess, uci: string, line: string[], previous?: Move): Fact[] {
  const { move, after } = play(chess, uci)
  const gains = achievements(chess, uci, line)
  const facts = rescues(chess, uci)
  // Taking back no more than was just lost is a recapture, not a piece that was there to be won.
  const takesBack =
    previous?.captured &&
    move.captured &&
    move.to === previous.to &&
    VALUE[move.captured] <= VALUE[previous.captured]
  if (takesBack) facts.push({ kind: 'recaptures', move: move.san, square: move.to })
  facts.push(...gains.filter((f) => !(takesBack && f.kind === 'takesHanging')), ...positionalGains(chess, uci))
  if (after.inCheck()) facts.push({ kind: after.isCheckmate() ? 'checkmates' : 'check', move: move.san })
  return facts
}

function problemsWith(chess: Chess, played: string, before: PositionEval, after: PositionEval): Fact[] {
  const { move, after: next } = play(chess, played)
  const replyLine = after.pv

  if (isMateFor(after.score) && !isMateFor(-before.score)) {
    return [{ kind: 'allowsMate', mateIn: MATE_SCORE - after.score, line: lineToSan(next, replyLine.slice(0, 8)) }]
  }
  if (!replyLine.length) return []

  const result = materialSwing(chess, [played, ...replyLine], move.color)
  const best = materialSwing(chess, before.pv, move.color)
  // Only blame material when the move played ends up worse off than the engine's move.
  if (result.points >= 0 || result.points >= best.points) return []

  const facts: Fact[] = []
  const reply = play(next, replyLine[0])
  if (reply.move.captured && exchangeGain(new Chess(next.fen()), reply.move.to) > 0) {
    facts.push({
      kind: 'leavesHanging',
      piece: reply.move.captured,
      square: reply.move.to,
      defended: next.attackers(reply.move.to, move.color).length > 0,
      reply: reply.move.san,
    })
  }
  for (const tactic of tacticsFrom(reply.after, reply.move.to)) {
    facts.push({ kind: 'allowsTactic', reply: reply.move.san, tactic })
  }
  facts.push({
    kind: 'losesMaterial',
    points: -result.points,
    line: lineToSan(chess, [played, ...replyLine].slice(0, result.plies)),
  })
  return facts
}

function missedBy(chess: Chess, played: string, before: PositionEval, after: PositionEval): Fact[] {
  const best = before.best!
  const mover = chess.turn()
  const bestSan = play(chess, best).move.san

  if (isMateFor(before.score)) {
    // Still mating, only more slowly, is not a missed mate.
    if (isMateFor(-after.score)) return []
    return [{ kind: 'missedMate', mateIn: MATE_SCORE - before.score, move: bestSan }]
  }

  const gain = materialSwing(chess, before.pv, mover)
  const got = materialSwing(chess, [played, ...after.pv], mover)
  if (gain.points <= got.points) return []

  const facts = achievements(chess, best, before.pv)
  if (gain.points > 0) {
    facts.push({
      kind: 'winsMaterial',
      points: gain.points,
      move: bestSan,
      line: lineToSan(chess, before.pv.slice(0, gain.plies)),
    })
  }
  return facts
}

function differencesBetween(chess: Chess, played: string, best: string): Fact[] {
  const mine = play(chess, played)
  const theirs = play(chess, best)
  const color = mine.move.color
  const opening = isOpening(chess)
  const facts: Fact[] = []

  if (isCastle(theirs.move)) {
    if (!isCastle(mine.move)) facts.push({ kind: 'castles', move: theirs.move.san })
  } else if (opening && developsPiece(theirs.move) && !developsPiece(mine.move)) {
    facts.push({ kind: 'develops', piece: theirs.move.piece, move: theirs.move.san })
  }
  if (
    !isCastle(mine.move) &&
    canStillCastle(chess, color) &&
    !canStillCastle(mine.after, color) &&
    canStillCastle(theirs.after, color)
  ) {
    facts.push({ kind: 'losesCastling', move: mine.move.san })
  }
  if (weakensKingShield(chess, mine.move) && !weakensKingShield(chess, theirs.move)) {
    facts.push({ kind: 'weakensShield', move: mine.move.san })
  }
  if (opening && centerControl(theirs.after, color) - centerControl(mine.after, color) >= 2) {
    facts.push({ kind: 'center', move: theirs.move.san })
  }
  return facts
}

/**
 * Collects the facts about the move at `index`. `before` and `after` are the
 * full-strength evaluations of the positions on either side of it.
 */
export function moveFacts(
  moves: string[],
  index: number,
  before: PositionEval,
  after: PositionEval,
  quality: Quality,
  start?: string,
): MoveFacts {
  const chess = replay(moves.slice(0, index), start)
  const played = moves[index]
  const { move, after: next } = play(chess, played)
  const weak = quality !== 'best' && quality !== 'good'
  const best = before.best

  const problems = weak ? problemsWith(chess, played, before, after) : []
  const missed = best && best !== played ? missedBy(chess, played, before, after) : []
  const sound = !weak && !missed.length

  return {
    fen: chess.fen(),
    mover: move.color,
    quality,
    stillWinning: isStillWinning(100 - winChance(after.score)),
    played: move.san,
    best: best ? play(chess, best).move.san : null,
    problems,
    // A sound move can still have passed up a forced mate.
    missed: weak ? missed : missed.filter((f) => f.kind === 'missedMate'),
    did: sound ? purposes(chess, played, [played, ...after.pv], chess.history({ verbose: true }).at(-1)) : [],
    differences: weak && best && !problems.length && !missed.length ? differencesBetween(chess, played, best) : [],
    bestLine: lineToSan(chess, before.pv.slice(0, LINE_LENGTH)),
    replyLine: lineToSan(next, after.pv.slice(0, LINE_LENGTH)),
    // Replaying keeps the history that repetition draws depend on.
    objective: objectiveFor(replay(moves.slice(0, index + 1), start), move.color, move, after),
  }
}
