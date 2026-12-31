import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import type { Quality } from '../analysis/grade'
import { stripTags } from '../explain/notation'
import { explain } from '../explain/templates'
import { MATE_SCORE } from '../engine/uciParse'
import { moveFacts } from './moveFacts'

/** The objective after the last of `game`, given the expected line from there. */
function objective(game: string, expected = '', score = 0, quality: Quality = 'good') {
  const chess = new Chess()
  const moves = game.split(' ').map((san) => chess.move(san).lan)
  const pv = (expected ? expected.split(' ') : []).map((san) => chess.move(san).lan)
  const before = { score: 0, best: moves.at(-1)!, pv: [moves.at(-1)!] }
  const after = { score, best: pv[0] ?? null, pv }
  return stripTags(explain(moveFacts(moves, moves.length - 1, before, after, quality)).objective ?? '')
}

describe('objective', () => {
  it('warns what the expected reply will attack', () => {
    expect(objective('e4 b6 Nf3', 'Bb7 Nc3')).toBe(
      'Black may reply: bishop from c8 to b7. That attacks the pawn on e4. Protect it.',
    )
  })

  it('puts a mate threat first', () => {
    expect(objective('f3 e5 g4', 'Qh4#', MATE_SCORE - 1, 'blunder')).toBe(
      'Black threatens checkmate in 1, starting with queen from d8 to h4, checkmate. ' +
        'Look for any way to stop it.',
    )
  })

  it('names a piece that is about to be lost', () => {
    expect(objective('e4 e5 Qh5 Nc6 Qxe5+', 'Nxe5', 900, 'blunder')).toBe(
      'Black may reply: knight captures the queen on e5. That wins the queen on e5. ' +
        'Get something back for it.',
    )
  })

  it('warns of a fork, and says what one is', () => {
    expect(objective('d4 Nc6 e4 Nb4 Qh5', 'Nxc2+')).toMatch(
      /knight captures the pawn on c2, check\. That forks \(attacks at once\) the king on e1/,
    )
  })

  it('gives one general goal only when nothing is urgent', () => {
    expect(objective('e4 e5 Nf3 Nc6 Bc4 Bc5 d3', 'Nf6 O-O')).toBe(
      'Black may reply: knight from g8 to f6. Nothing urgent there, so castle (a king move to safety) soon.',
    )
    expect(objective('e4 e6', 'd4 d5')).toBe(
      'White may reply: pawn from d2 to d4. Nothing urgent there, so bring out the knight on b8.',
    )
  })

  it('follows the engine line when choosing what to develop', () => {
    expect(objective('d4', 'd5 Bf4')).toMatch(/bring out the bishop on c1\.$/)
  })
})
