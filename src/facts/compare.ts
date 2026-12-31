import { Chess, type Color, type Move, type PieceSymbol, type Square } from 'chess.js'
import { winChance, type PositionEval } from '../analysis/grade'
import { MATE_SCORE } from '../engine/uciParse'
import { fromUci, replay } from '../game/rules'
import { balance, exchangeGain, hangingPieces, other, pieces, VALUE, type Placed } from './board'
import {
  canStillCastle,
  CENTER,
  centerControl,
  isCastle,
  isOpening,
  passedPawns,
  undeveloped,
} from './positional'
import { imbalance, outcomeFor, settle, settledBalance, type Imbalance, type Outcome } from './settle'
import { tacticsFrom, type Tactic } from './tactics'

/** Which of the two lines: the one after the move played, or after the engine's move. */
export type Side = 'mine' | 'best'

/** The same measure taken in both lines. */
export interface Both<T> {
  mine: T
  best: T
}

export type CastleState = 'castled' | 'can' | 'lost' | 'unable'
export type Weakness = 'doubled' | 'isolated' | 'passed'
export interface Center {
  /** Pieces of the mover standing in the center. */
  on: Placed[]
  /** Central squares the mover attacks. */
  attacks: Square[]
}

/** Something that is different between the two lines. `owner` is whose pieces it is about. */
export type Difference =
  /** Positive: the mover forces mate. Negative: the mover gets mated. Null: no forced mate. */
  | ({ kind: 'mate' } & Both<number | null>)
  /** Points the mover gained or lost since before the move, and who has which extra pieces then. */
  | ({ kind: 'material'; extra: Both<Imbalance> } & Both<number>)
  /** In one line only, the move itself leaves pieces of the mover open to capture. */
  | { kind: 'exposed'; line: Side; move: string; pieces: Placed[]; outcome: Outcome }
  /** In one line only, the first reply newly threatens to win pieces of the mover. */
  | { kind: 'threatened'; line: Side; reply: string; pieces: Placed[]; outcome: Outcome }
  | { kind: 'replyTactic'; line: Side; reply: string; tactic: Tactic; outcome: Outcome }
  /** In one line only, the move itself threatens to win something. */
  | { kind: 'threatens'; line: Side; move: string; piece: Placed; outcome: Outcome }
  | ({ kind: 'loose'; owner: Color } & Both<Placed[]>)
  | ({ kind: 'castling' } & Both<CastleState>)
  | ({ kind: 'kingPressure'; owner: Color } & Both<Square[]>)
  | ({ kind: 'shield' } & Both<Square[]>)
  | ({ kind: 'development'; owner: Color } & Both<Placed[]>)
  | ({ kind: 'pawns'; owner: Color; weakness: Weakness } & Both<Square[]>)
  | ({ kind: 'center' } & Both<Center>)
  /** Squares reached by knights, bishops, rooks and queens; `type` differs the most. */
  | ({ kind: 'activity'; type: PieceSymbol } & Both<{ total: number; squares: Square[]; reached: number }>)

export type ThreatDifference = Extract<Difference, { outcome: Outcome }>
export type Attack = Extract<Difference, { kind: 'threatens' }>

/** What the better move does, said after what the other move allowed. */
export interface Achieves {
  /** It attacks this first. */
  attacks: Placed | null
  /** The piece in trouble can use this square, which was no use after the move played. */
  escape: { piece: Placed; to: Square } | null
}

/** The one main reason the other move is better. Only ever drawn from facts that favor it. */
export type Reason =
  | ({ kind: 'mate' } & Both<number | null>)
  | ({ kind: 'material'; extra: Both<Imbalance> } & Both<number>)
  /** The move played allowed a threat that costs something. */
  | { kind: 'allowed'; threat: ThreatDifference; achieves: Achieves }
  /** The better move wins something that the move played leaves alone. */
  | { kind: 'missed'; threat: Attack }

/** A lasting weakness the better move accepts. Material is never listed: see `mainReason`. */
export type Downside = { kind: 'pawns'; weakness: 'doubled' | 'isolated'; squares: Square[] } | { kind: 'castling' }

export interface Line {
  /** Moves from the position before the move, in UCI form and in standard notation. */
  uci: string[]
  san: string[]
}

export interface Comparison {
  /** Position before the move. */
  fen: string
  mover: Color
  /** Each line, followed until captures, checks and threats are over. */
  mine: Line
  best: Line
  /** False when an expected line ran out before things calmed down. */
  settled: Both<boolean>
  /** Mover's winning chances (0 to 100) after each move, searched to the same depth. */
  chances: Both<number>
  /** The two are so close that neither is clearly better. */
  minor: boolean
  /** The computer's move scored clearly higher. */
  better: boolean
  /** Null when no clear reason was found, or the computer's move did not score higher. */
  reason: Reason | null
  downside: Downside | null
  /** The differences that help explain the result. */
  key: Difference[]
  /** The other detected differences. */
  differences: Difference[]
}

/** Winning chances closer than this (percentage points) are a matter of taste. */
export const MINOR_GAP = 5
const MAX_DIFFERENCES = 8
/** Smallest differences worth mentioning. */
const CENTER_GAP = 2
const PRESSURE_GAP = 2
const ACTIVITY_GAP = 5

const FILES = 'abcdefgh'
const ALL_SQUARES = [...FILES].flatMap((file) => [1, 2, 3, 4, 5, 6, 7, 8].map((rank) => `${file}${rank}` as Square))

const id = (piece: Placed) => `${piece.type}${piece.square}`
const without = (list: Placed[], gone: Placed[]) => {
  const ids = new Set(gone.map(id))
  return list.filter((p) => !ids.has(id(p)))
}
const placed = ({ square, type }: Placed): Placed => ({ square, type })

function playLine(start: Chess, uci: string[]) {
  const chess = new Chess(start.fen())
  const moves: Move[] = uci.map((m) => chess.move(fromUci(m)))
  return { chess, moves }
}

/** A line cut where it calms down, no sooner than `atLeast` half-moves if it reaches that far. */
function prepare(start: Chess, uci: string[], atLeast: number) {
  const { plies, settled } = settle(start, uci, atLeast)
  const cut = uci.slice(0, plies)
  return { uci: cut, moves: playLine(start, cut).moves, settled }
}

type Prepared = ReturnType<typeof prepare>

function castling(start: Chess, end: Chess, moves: Move[], mover: Color): CastleState {
  if (moves.some((m) => m.color === mover && isCastle(m))) return 'castled'
  if (canStillCastle(end, mover)) return 'can'
  return canStillCastle(start, mover) ? 'lost' : 'unable'
}

const kingOf = (chess: Chess, color: Color) => pieces(chess, color).find((p) => p.type === 'k')!.square

const distance = (a: Square, b: Square) =>
  Math.max(Math.abs(a.charCodeAt(0) - b.charCodeAt(0)), Math.abs(Number(a[1]) - Number(b[1])))

/** The king's square and its neighbours that the other side attacks. */
function kingPressure(chess: Chess, color: Color): Square[] {
  const king = kingOf(chess, color)
  return ALL_SQUARES.filter((s) => distance(s, king) <= 1 && chess.isAttacked(s, other(color)))
}

/** Pawns next to and in front of a king on a wing, or null when the king is elsewhere. */
function shield(chess: Chess, color: Color): Square[] | null {
  const king = kingOf(chess, color)
  const home = color === 'w' ? 1 : 8
  if (Number(king[1]) !== home || !'abcgh'.includes(king[0])) return null
  const forward = color === 'w' ? 1 : -1
  return pieces(chess, color)
    .filter((p) => p.type === 'p')
    .map((p) => p.square)
    .filter((s) => {
      const ahead = (Number(s[1]) - home) * forward
      return Math.abs(s.charCodeAt(0) - king.charCodeAt(0)) <= 1 && ahead >= 1 && ahead <= 2
    })
    .sort()
}

function weakPawns(chess: Chess, color: Color): Record<Weakness, Square[]> {
  const pawns = pieces(chess, color)
    .filter((p) => p.type === 'p')
    .map((p) => p.square)
    .sort()
  const onFile = (file: number) => pawns.filter((s) => FILES.indexOf(s[0]) === file)
  return {
    doubled: pawns.filter((s) => onFile(FILES.indexOf(s[0])).length > 1),
    isolated: pawns.filter((s) => {
      const file = FILES.indexOf(s[0])
      return !onFile(file - 1).length && !onFile(file + 1).length
    }),
    passed: passedPawns(chess, color).sort(),
  }
}

function center(chess: Chess, color: Color): Center {
  return {
    on: CENTER.flatMap((square) => {
      const piece = chess.get(square)
      return piece?.color === color ? [{ square, type: piece.type }] : []
    }),
    attacks: CENTER.filter((square) => chess.attackers(square, color).length > 0),
  }
}

/** How many squares, not held by their own side, each knight, bishop, rook and queen reaches. */
function activity(chess: Chess, color: Color) {
  const reached = new Map<Square, number>()
  for (const square of ALL_SQUARES) {
    if (chess.get(square)?.color === color) continue
    for (const from of chess.attackers(square, color)) reached.set(from, (reached.get(from) ?? 0) + 1)
  }
  return pieces(chess, color)
    .filter((p) => p.type !== 'p' && p.type !== 'k')
    .map((p) => ({ ...p, reached: reached.get(p.square) ?? 0 }))
}

/** What the first two half-moves of a line threaten, for either side. */
function threats(start: Chess, line: Prepared) {
  const [first, reply] = line.moves
  const mover = first.color
  const afterMove = playLine(start, line.uci.slice(0, 1)).chess
  const over = afterMove.isGameOver()
  // A piece that has just taken something of equal value is part of a trade, not a threat.
  const traded = (p: Placed) =>
    Boolean(first.captured) && p.square === first.to && VALUE[first.captured!] >= VALUE[p.type]
  const threatens = over
    ? []
    : hangingPieces(afterMove, other(mover))
        .filter((p) => !(first.captured && p.square === first.to))
        .map(placed)
  const exposed = over ? [] : hangingPieces(afterMove, mover).filter((p) => !traded(p)).map(placed)
  if (!reply) return { threatens, exposed, threatened: [] as Placed[], tactics: [] as Tactic[], reply: null }
  const afterReply = playLine(start, line.uci.slice(0, 2)).chess
  return {
    threatens,
    exposed,
    // Only what was not already open to capture before the reply.
    threatened: without(
      hangingPieces(afterReply, mover)
        // After a check the turn cannot be passed, so `exposed` is empty. Pieces already attacked
        // then were not put under attack by the reply.
        .filter((p) => !traded(p) && !(afterMove.inCheck() && afterMove.isAttacked(p.square, other(mover))))
        .map(placed),
      exposed,
    ),
    tactics: tacticsFrom(afterReply, reply.to),
    reply: reply.san,
  }
}

/** Mate in `n` for the mover (positive) or against (negative), from the score after the move. */
function mateFrom(after: PositionEval): number | null {
  if (Math.abs(after.score) <= MATE_SCORE - 1000) return null
  // `after` is scored for the opponent. The move itself counts towards the mover's mate.
  const moves = MATE_SCORE - Math.abs(after.score)
  return after.score < 0 ? moves + 1 : -Math.max(moves, 1)
}

/** Everything that differs between the lines and where they end, most important first. */
function compareEnds(start: Chess, lines: Both<Prepared>): Difference[] {
  const mover = start.turn()
  const enemy = other(mover)
  const opening = isOpening(start)
  const end = (line: Prepared) => playLine(start, line.uci)
  const ends = { mine: end(lines.mine), best: end(lines.best) }
  const both = <T>(measure: (chess: Chess, moves: Move[]) => T): Both<T> => ({
    mine: measure(ends.mine.chess, ends.mine.moves),
    best: measure(ends.best.chess, ends.best.moves),
  })
  const found: [number, Difference][] = []
  const add = (weight: number, difference: Difference) => found.push([weight, difference])
  // Pieces already named as threatened are not listed again as loose.
  const named = new Set<string>()

  const points = (line: Prepared) => settledBalance(start, line.uci, mover) - balance(start, mover)
  const gained = { mine: points(lines.mine), best: points(lines.best) }
  // Material is only compared once the captures in both lines are over.
  if (lines.mine.settled && lines.best.settled && gained.mine !== gained.best) {
    add(90 + Math.abs(gained.best - gained.mine), {
      kind: 'material',
      ...gained,
      extra: { mine: imbalance(start, lines.mine.uci, mover), best: imbalance(start, lines.best.uci, mover) },
    })
  }

  const near = { mine: threats(start, lines.mine), best: threats(start, lines.best) }
  for (const line of ['mine', 'best'] as const) {
    const here = near[line]
    const there = near[line === 'mine' ? 'best' : 'mine']
    const move = lines[line].moves[0].san
    const follow = (piece: Placed, from: number) => outcomeFor(start, lines[line].uci, piece, from)
    /** The piece that fares worst speaks for the group. */
    const worst = (group: Placed[], from: number) => {
      const all = group.map((piece) => follow(piece, from))
      return all.find((o) => o.lost) ?? all.find((o) => o.forced) ?? all[0]
    }

    const exposed = without(here.exposed, there.exposed)
    if (exposed.length) add(85, { kind: 'exposed', line, move, pieces: exposed, outcome: worst(exposed, 1) })

    // A fork, pin or skewer already says what it threatens.
    const covered: Placed[] = []
    for (const tactic of here.tactics) {
      if (there.tactics.some((t) => t.type === tactic.type)) continue
      const targets = tactic.type === 'fork' ? tactic.targets : [tactic.front, tactic.back]
      covered.push(...targets)
      const outcome = worst(
        targets.filter((p) => p.type !== 'k'),
        2,
      )
      add(82, { kind: 'replyTactic', line, reply: here.reply!, tactic, outcome })
    }
    const threatened = without(without(here.threatened, [...there.threatened, ...there.exposed]), covered)
    if (threatened.length) {
      add(80, { kind: 'threatened', line, reply: here.reply!, pieces: threatened, outcome: worst(threatened, 2) })
    }
    for (const piece of [...exposed, ...threatened, ...covered]) named.add(id(piece))

    for (const piece of without(here.threatens, there.threatens)) {
      named.add(id(piece))
      add(60 + VALUE[piece.type] / 100, { kind: 'threatens', line, move, piece, outcome: follow(piece, 1) })
    }
  }

  for (const owner of [mover, enemy]) {
    const loose = both((chess) => hangingPieces(chess, owner).map(placed))
    const mine = without(loose.mine, loose.best).filter((p) => !named.has(id(p)))
    const best = without(loose.best, loose.mine).filter((p) => !named.has(id(p)))
    if (mine.length || best.length) add(70, { kind: 'loose', owner, mine, best })
  }

  const castle = both((chess, moves) => castling(start, chess, moves, mover))
  if (castle.mine !== castle.best) add(55, { kind: 'castling', ...castle })

  for (const owner of [mover, enemy]) {
    const pressure = both((chess) => kingPressure(chess, owner))
    if (Math.abs(pressure.mine.length - pressure.best.length) >= PRESSURE_GAP) {
      add(owner === mover ? 50 : 45, { kind: 'kingPressure', owner, ...pressure })
    }
  }
  const cover = both((chess) => shield(chess, mover))
  if (cover.mine && cover.best && cover.mine.length !== cover.best.length) {
    add(48, { kind: 'shield', mine: cover.mine, best: cover.best })
  }

  if (opening) {
    for (const owner of [mover, enemy]) {
      const home = both((chess) => undeveloped(chess, owner))
      if (home.mine.length !== home.best.length) {
        add(owner === mover ? 40 : 28, { kind: 'development', owner, ...home })
      }
    }
  }

  for (const owner of [mover, enemy]) {
    const pawns = both((chess) => weakPawns(chess, owner))
    for (const weakness of ['passed', 'doubled', 'isolated'] as const) {
      const squares = { mine: pawns.mine[weakness], best: pawns.best[weakness] }
      if (squares.mine.length === squares.best.length) continue
      add((weakness === 'passed' ? 34 : 30) - (owner === mover ? 0 : 5), { kind: 'pawns', owner, weakness, ...squares })
    }
  }

  const middle = both((chess) => center(chess, mover))
  const pawnsIn = (c: Center) => c.on.filter((p) => p.type === 'p').length
  const control = both((chess) => centerControl(chess, mover))
  if (Math.abs(control.mine - control.best) >= CENTER_GAP || pawnsIn(middle.mine) !== pawnsIn(middle.best)) {
    add(35, { kind: 'center', ...middle })
  }

  const active = both((chess) => activity(chess, mover))
  const total = (list: { reached: number }[]) => list.reduce((sum, p) => sum + p.reached, 0)
  if (Math.abs(total(active.mine) - total(active.best)) >= ACTIVITY_GAP) {
    const gap = (type: PieceSymbol) =>
      total(active.best.filter((p) => p.type === type)) - total(active.mine.filter((p) => p.type === type))
    const sign = Math.sign(total(active.best) - total(active.mine))
    const [type] = (['n', 'b', 'r', 'q'] as PieceSymbol[]).sort((a, b) => (gap(b) - gap(a)) * sign)
    const measure = (list: (Placed & { reached: number })[]) => ({
      total: total(list),
      squares: list.filter((p) => p.type === type).map((p) => p.square),
      reached: total(list.filter((p) => p.type === type)),
    })
    add(20, { kind: 'activity', type, mine: measure(active.mine), best: measure(active.best) })
  }

  return found.sort((a, b) => b[0] - a[0]).map(([, difference]) => difference)
}

/** Whether a difference speaks for the computer's choice. */
export function favorsBest(d: Difference, mover: Color): boolean {
  // More of something bad about the opponent's pieces counts the other way round.
  const sign = 'owner' in d && d.owner !== mover ? -1 : 1
  const fewer = (mine: unknown[], best: unknown[]) => (mine.length - best.length) * sign > 0
  switch (d.kind) {
    case 'mate':
      return true
    case 'material':
      return d.best > d.mine
    case 'exposed':
    case 'threatened':
    case 'replyTactic':
      return d.line === 'mine'
    case 'threatens':
      return d.line === 'best'
    case 'loose':
    case 'kingPressure':
    case 'development':
      return fewer(d.mine, d.best)
    case 'pawns':
      // Passed pawns are the one entry in this list that is good to have.
      return d.weakness === 'passed' ? fewer(d.best, d.mine) : fewer(d.mine, d.best)
    case 'castling': {
      const rank: Record<CastleState, number> = { castled: 2, can: 1, lost: 0, unable: 0 }
      return rank[d.best] > rank[d.mine]
    }
    case 'shield':
      return d.best.length > d.mine.length
    case 'center':
      return d.best.attacks.length + d.best.on.length > d.mine.attacks.length + d.mine.on.length
    case 'activity':
      return d.best.total > d.mine.total
  }
}

/** A square the piece goes to in the better line that was no use to it after the move played. */
function escapeSquare(start: Chess, lines: Both<Prepared>, piece: Placed): Achieves['escape'] {
  // Only a piece that already stood there before the move can be followed in both lines.
  const standing = start.get(piece.square)
  if (standing?.type !== piece.type || standing.color !== start.turn()) return null
  const move = lines.best.moves.find((m) => m.color === start.turn() && m.from === piece.square)
  if (!move || move.captured) return null
  const there = playLine(start, lines.mine.uci.slice(0, 2)).chess
  const same = there.moves({ square: piece.square, verbose: true }).find((m) => m.to === move.to)
  if (same) {
    there.move(same)
    if (exchangeGain(there, move.to) === 0) return null
  }
  return { piece, to: move.to }
}

function mainReason(start: Chess, lines: Both<Prepared>, found: Difference[]): Reason | null {
  for (const d of found) {
    if (d.kind === 'mate') return { kind: 'mate', mine: d.mine, best: d.best }
  }
  // An unfinished line cannot be trusted to say what is won or lost in the end.
  const settled = lines.mine.settled && lines.best.settled
  const material = found.find((d) => d.kind === 'material')
  if (material) {
    // Ending with more material after the move played contradicts any smaller reason.
    if (material.mine > material.best) return null
    return { kind: 'material', mine: material.mine, best: material.best, extra: material.extra }
  }
  const allowed = found.find(
    (d): d is ThreatDifference =>
      'outcome' in d &&
      d.kind !== 'threatens' &&
      d.line === 'mine' &&
      // Having no safe square shows on the spot, however the line ends.
      (d.outcome.forced !== null || (settled && d.outcome.lost)),
  )
  if (allowed) {
    const attack = found.find((d): d is Attack => d.kind === 'threatens' && d.line === 'best')
    return {
      kind: 'allowed',
      threat: allowed,
      achieves: { attacks: attack?.piece ?? null, escape: escapeSquare(start, lines, allowed.outcome.piece) },
    }
  }
  const missed = found.find(
    (d): d is Attack => settled && d.kind === 'threatens' && d.line === 'best' && d.outcome.lost,
  )
  return missed ? { kind: 'missed', threat: missed } : null
}

/** A weakness the computer's choice leaves behind. */
function downsideOf(start: Chess, lines: Both<Prepared>): Downside | null {
  const mover = start.turn()
  const at = (line: Prepared) => playLine(start, line.uci)
  const ends = { mine: at(lines.mine), best: at(lines.best) }
  const weak = {
    start: weakPawns(start, mover),
    mine: weakPawns(ends.mine.chess, mover),
    best: weakPawns(ends.best.chess, mover),
  }
  for (const weakness of ['doubled', 'isolated'] as const) {
    if (weak.best[weakness].length > Math.max(weak.mine[weakness].length, weak.start[weakness].length)) {
      const squares = weak.best[weakness].filter((s) => !weak.start[weakness].includes(s))
      return { kind: 'pawns', weakness, squares }
    }
  }
  const castle = (side: Side) => castling(start, ends[side].chess, ends[side].moves, mover)
  return castle('best') === 'lost' && castle('mine') !== 'lost' ? { kind: 'castling' } : null
}

/**
 * Compares the move at `index` with the engine's move `best`. The two evaluations
 * are of the positions after each move, searched to the same depth.
 */
export function compareMoves(
  moves: string[],
  index: number,
  best: string,
  afterPlayed: PositionEval,
  afterBest: PositionEval,
  from?: string,
): Comparison {
  const start = replay(moves.slice(0, index), from)
  const mover = start.turn()
  const full = { mine: [moves[index], ...afterPlayed.pv], best: [best, ...afterBest.pv] }
  // Positions are only comparable about equally far along: follow both to where the later one calms down.
  const furthest = Math.max(settle(start, full.mine).plies, settle(start, full.best).plies)
  const lines = { mine: prepare(start, full.mine, furthest), best: prepare(start, full.best, furthest) }
  const chances = { mine: 100 - winChance(afterPlayed.score), best: 100 - winChance(afterBest.score) }
  const mate = { mine: mateFrom(afterPlayed), best: mateFrom(afterBest) }
  const minor = Math.abs(chances.best - chances.mine) < MINOR_GAP && mate.mine === mate.best

  const found = compareEnds(start, lines)
  // Mating one move sooner or later is not a difference worth naming.
  if (Math.sign(mate.mine ?? 0) !== Math.sign(mate.best ?? 0)) found.unshift({ kind: 'mate', ...mate })

  // A reason explains a result, so it is only looked for where the winning chances show one.
  const better = !minor && chances.best > chances.mine
  const reason = better ? mainReason(start, lines, found) : null
  const downside = reason ? downsideOf(start, lines) : null
  const key = found.filter((d) => {
    if (!reason) return false
    const costs = 'outcome' in d && d.outcome.lost && favorsBest(d, mover)
    switch (reason.kind) {
      case 'mate':
        return d.kind === 'mate'
      case 'material':
        return d.kind === 'material' || costs
      case 'allowed':
        // The better move's attack is part of the reason it is given alongside.
        return d === reason.threat || (d.kind === 'threatens' && d.line === 'best') || costs
      case 'missed':
        return d === reason.threat || costs
    }
  })
  const shown = (line: Prepared): Line => ({ uci: line.uci, san: line.moves.map((m) => m.san) })
  return {
    fen: start.fen(),
    mover,
    mine: shown(lines.mine),
    best: shown(lines.best),
    settled: { mine: lines.mine.settled, best: lines.best.settled },
    chances,
    minor,
    better,
    reason,
    downside,
    key,
    differences: found.filter((d) => !key.includes(d)).slice(0, MAX_DIFFERENCES),
  }
}
