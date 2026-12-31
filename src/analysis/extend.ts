import type { UciEngine } from '../engine/uciEngine'
import { settle } from '../facts/settle'
import { replay } from '../game/rules'
import { evaluatePosition } from './evaluate'
import type { PositionEval } from './grade'

/** Extra searches spent on one line before giving up on it calming down. */
const MAX_EXTRA = 2

/**
 * Lengthens the expected line of `found` until the captures and checks in it are over.
 * `moves` ends with the move that led to the evaluated position. The score is not changed.
 */
export async function settleLine(
  engine: Pick<UciEngine, 'search'>,
  moves: string[],
  found: PositionEval,
  signal?: AbortSignal,
  from?: string,
): Promise<PositionEval> {
  const before = moves.slice(0, -1)
  const start = replay(before, from)
  let pv = found.pv
  for (let i = 0; i < MAX_EXTRA; i++) {
    const line = [moves[before.length], ...pv]
    if (settle(start, line).settled) break
    const more = await evaluatePosition(engine, [...before, ...line], signal, from)
    if (!more.pv.length) break
    pv = [...pv, ...more.pv]
  }
  return { ...found, pv }
}
