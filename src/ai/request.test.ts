import { describe, expect, it } from 'vitest'
import { explain } from '../explain/templates'
import type { MoveFacts } from '../facts/moveFacts'
import { explainRequest } from './request'

const facts: MoveFacts = {
  // After 1. e4 e5 2. Nf3 Nc6 3. Bc4: Black to move.
  fen: 'r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3',
  mover: 'b',
  quality: 'mistake',
  stillWinning: false,
  played: 'h6',
  best: 'Nf6',
  problems: [],
  missed: [],
  did: [],
  differences: [],
  bestLine: ['Nf6'],
  replyLine: ['d4'],
  objective: { kind: 'castle' },
}

const request = (changes: Partial<MoveFacts>) => {
  const changed = { ...facts, ...changes }
  return explainRequest(changed, explain(changed, { style: 'plain', viewer: 'b' }), 5, true)
}

describe('explainRequest', () => {
  it('does not ask about a weak move with no detected reason', () => {
    expect(request({})).toBeNull()
  })

  it('does not ask when nothing at all was detected', () => {
    expect(request({ quality: 'good', objective: { kind: 'none' } })).toBeNull()
  })

  it('sends the detected facts as sentences, with moves in words', () => {
    expect(request({ problems: [{ kind: 'weakensShield', move: 'h6' }] })).toMatchObject({
      style: 'plain',
      side: 'Black',
      moveNumber: 3,
      played: 'pawn from h7 to h6',
      reasons: ['Pawn from h7 to h6 loosens the pawns that shelter the king.'],
      objective: 'Castle (a king move to safety) soon.',
      bestLine: ['1. You: knight to f6.'],
    })
  })

  it('keeps standard notation when that setting is chosen', () => {
    const changed = { ...facts, problems: [{ kind: 'weakensShield' as const, move: 'h6' }] }
    const sent = explainRequest(changed, explain(changed, { style: 'chess', viewer: 'b' }), 5, true, 'chess')
    expect(sent).toMatchObject({ style: 'chess', played: 'h6', bestLine: ['Nf6'] })
  })
})
