import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { gameResult, needsPromotion, replay } from './rules'

describe('rules', () => {
  it('reports checkmate', () => {
    expect(gameResult(replay(['f2f3', 'e7e5', 'g2g4', 'd8h4']))).toBe('Checkmate. Black wins.')
  })

  it('reports threefold repetition from the move history', () => {
    const shuffle = ['g1f3', 'g8f6', 'f3g1', 'f6g8']
    expect(gameResult(replay([...shuffle, ...shuffle]))).toBe('Draw by threefold repetition.')
  })

  it('detects promotion moves', () => {
    const chess = new Chess('8/P6k/8/8/8/8/7K/8 w - - 0 1')
    expect(needsPromotion(chess, 'a7', 'a8')).toBe(true)
    expect(needsPromotion(chess, 'h2', 'h3')).toBe(false)
  })
})
