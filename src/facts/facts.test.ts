import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { exchangeGain, hangingPieces, materialSwing } from './board'
import { centerControl, passedPawns, undeveloped, weakensKingShield } from './positional'
import { tacticsFrom } from './tactics'

describe('exchangeGain', () => {
  const gain = (fen: string) => exchangeGain(new Chess(fen), 'd5')

  it('counts a free piece in full', () => {
    expect(gain('4k3/8/8/3n4/8/8/8/3RK3 w - - 0 1')).toBe(3)
  })

  it('subtracts the recapture, and never forces a bad capture', () => {
    // Rook takes a defended knight: 3 for 5 is not worth it.
    expect(gain('4k3/8/4p3/3n4/8/8/8/3RK3 w - - 0 1')).toBe(0)
    // Pawn takes the same knight: 3 for 1.
    expect(gain('4k3/8/4p3/3n4/4P3/8/8/4K3 w - - 0 1')).toBe(2)
  })

  it('ignores captures by a pinned piece', () => {
    expect(gain('4r1k1/8/8/3p4/8/4N3/8/4K3 w - - 0 1')).toBe(0)
  })
})

describe('hangingPieces', () => {
  it('reports loose pieces for either side without moving', () => {
    const chess = new Chess('4k3/8/8/3n4/8/8/8/3RK3 b - - 0 1')
    expect(hangingPieces(chess, 'b')).toEqual([{ square: 'd5', type: 'n', defended: false }])
    expect(hangingPieces(chess, 'w')).toEqual([])
  })

  it('finds nothing at the start', () => {
    expect(hangingPieces(new Chess(), 'w')).toEqual([])
  })
})

describe('tacticsFrom', () => {
  it('finds a knight fork of king and rook', () => {
    const [fork] = tacticsFrom(new Chess('r3k3/2N5/8/8/8/8/8/4K3 b - - 0 1'), 'c7')
    expect(fork).toMatchObject({ type: 'fork', targets: [{ square: 'e8' }, { square: 'a8' }] })
  })

  it('finds a pin against the king', () => {
    expect(tacticsFrom(new Chess('4k3/8/2n5/1B6/8/8/8/4K3 b - - 0 1'), 'b5')).toMatchObject([
      { type: 'pin', front: { square: 'c6' }, back: { square: 'e8' } },
    ])
  })

  it('finds a skewer of king and queen', () => {
    expect(tacticsFrom(new Chess('4q3/8/8/4k3/8/8/8/K3R3 b - - 0 1'), 'e1')).toMatchObject([
      { type: 'skewer', front: { square: 'e5' }, back: { square: 'e8' } },
    ])
  })

  it('reports nothing for a piece that can simply be taken', () => {
    expect(tacticsFrom(new Chess('r2qk3/2N5/8/8/8/8/8/4K3 b - - 0 1'), 'c7')).toEqual([])
  })

  it('reports nothing for a quiet developing move', () => {
    const chess = new Chess()
    chess.move('Nf3')
    expect(tacticsFrom(chess, 'f3')).toEqual([])
  })
})

describe('materialSwing', () => {
  it('finishes an exchange the line stops in the middle of', () => {
    const chess = new Chess('4k3/8/4p3/3n4/8/8/8/3RK3 w - - 0 1')
    expect(materialSwing(chess, ['d1d5'], 'w').points).toBe(-2)
    expect(materialSwing(chess, ['d1d5', 'e6d5'], 'w').points).toBe(-2)
  })
})

describe('positional facts', () => {
  it('lists undeveloped minor pieces', () => {
    const chess = new Chess()
    chess.move('Nf3')
    expect(undeveloped(chess, 'w').map((p) => p.square)).toEqual(['b1', 'c1', 'f1'])
  })

  it('measures central control', () => {
    const chess = new Chess()
    expect(centerControl(chess, 'w')).toBe(0)
    chess.move('e4')
    expect(centerControl(chess, 'w')).toBe(2)
  })

  it('notices a pawn leaving the castled king', () => {
    const chess = new Chess('6k1/8/8/8/8/8/P4PPP/6K1 w - - 0 1')
    const push = (san: string) => weakensKingShield(chess, new Chess(chess.fen()).move(san))
    expect(push('g4')).toBe(true)
    expect(push('a4')).toBe(false)
  })

  it('finds passed pawns', () => {
    expect(passedPawns(new Chess('4k3/6p1/8/P7/8/8/6P1/4K3 w - - 0 1'), 'w')).toEqual(['a5'])
  })
})
