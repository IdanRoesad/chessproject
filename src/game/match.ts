import { evaluatePosition } from '../analysis/evaluate'
import type { PositionEval } from '../analysis/grade'
import { opponentSearch, pickMove, type Choice } from '../engine/levels'
import type { UciEngine } from '../engine/uciEngine'
import { legalUciMoves, replay } from './rules'

/** An engine-vs-engine game, with the full-strength evaluations that judge it. */
export interface MatchRecord {
  moves: string[]
  /** How each move was picked. */
  choices: Choice[]
  /** Empty before the first move, then one more than `moves`. */
  positions: PositionEval[]
}

export const EMPTY_MATCH: MatchRecord = { moves: [], choices: [], positions: [] }

type Searcher = Pick<UciEngine, 'search'>

export interface MatchEngines {
  white: Searcher
  black: Searcher
  /** Full strength; never chooses a move. */
  analyst: Searcher
}

export interface Ratings {
  white: number
  black: number
}

/** The match as it stood after `ply` moves, for carrying on from there. */
export const rewindMatch = ({ moves, choices, positions }: MatchRecord, ply: number): MatchRecord => ({
  moves: moves.slice(0, ply),
  choices: choices.slice(0, ply),
  positions: positions.slice(0, ply + 1),
})

/** Lets the side to move play one move and evaluates the result. The game must not be over. */
export async function advanceMatch(
  engines: MatchEngines,
  ratings: Ratings,
  record: MatchRecord,
  signal?: AbortSignal,
  random?: () => number,
  /** Evaluations already made, so a position reached again is explained the same way. */
  known = new Map<string, PositionEval>(),
): Promise<MatchRecord> {
  const { moves, choices, positions } = record
  const side = moves.length % 2 === 0 ? 'white' : 'black'
  const evaluate = async (line: string[]) => {
    const found = known.get(line.join(' ')) ?? (await evaluatePosition(engines.analyst, line, signal))
    known.set(line.join(' '), found)
    return found
  }
  const before = positions[moves.length] ?? (await evaluate(moves))

  const found = await engines[side].search(opponentSearch(ratings[side], moves), signal)
  const legal = legalUciMoves(replay(moves))
  const { move, choice } = pickMove(ratings[side], found, legal, random)
  if (!legal.includes(move)) throw new Error(`The engine returned an illegal move: ${move}`)

  const next = [...moves, move]
  const after = await evaluate(next)
  return {
    moves: next,
    choices: [...choices, choice],
    positions: [...positions.slice(0, moves.length), before, after],
  }
}
