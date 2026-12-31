import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SearchRequest } from '../engine/uciEngine'
import type { SavedGame } from '../game/record'
import { analyzeGame } from './analyzeGame'
import type { PositionEval } from './grade'
import { evalAt, missingTries, NO_ANALYSIS, trimAnalysis, type Analysis } from './stored'

const stored = new Map<string, Analysis>()
vi.mock('../storage/db', () => ({
  loadAnalysis: async (id: string) => stored.get(id) ?? { positions: [], tries: {} },
  saveAnalysis: async (id: string, analysis: Analysis) => void stored.set(id, analysis),
}))

const at = (score: number): PositionEval => ({ score, best: null, pv: [] })
const OLD = ['e2e4', 'e7e5', 'd1h5', 'b8c6']
const full: Analysis = { positions: [0, 1, 2, 3, 4].map(at), tries: {} }

describe('trimAnalysis', () => {
  it('leaves a game that has only grown alone', () => {
    expect(trimAnalysis(full, OLD, [...OLD, 'f1c4'])).toBe(full)
  })

  it('sets aside the positions of moves that left the game', () => {
    const moves = ['e2e4', 'e7e5', 'g1f3']
    const trimmed = trimAnalysis(full, OLD, moves)
    expect(trimmed.positions.map((p) => p.score)).toEqual([0, 1, 2])
    expect(trimmed.tries).toEqual({ 'e2e4 e7e5 d1h5': at(3), 'e2e4 e7e5 d1h5 b8c6': at(4) })
    expect(evalAt(trimmed, moves, ['e2e4', 'e7e5', 'd1h5'])).toEqual(at(3))
    expect(evalAt(trimmed, moves, ['e2e4', 'e7e5'])).toEqual(at(2))
  })
})

describe('analyzeGame', () => {
  const game: SavedGame = {
    id: 'g',
    createdAt: 0,
    color: 'w',
    rating: 1500,
    moves: ['e2e4', 'e7e5', 'g1f3'],
    resigned: false,
    takebacks: [{ from: 2, moves: OLD }],
  }
  const searched: string[] = []
  const engine = () => ({
    async search({ moves }: SearchRequest) {
      searched.push(moves.join(' '))
      return { bestMove: 'a2a3', candidates: [{ move: 'a2a3', score: 0, multipv: 1, depth: 15, pv: ['a2a3'] }] }
    },
  })
  const run = () => analyzeGame(game, engine, new AbortController().signal, () => {})

  beforeEach(() => {
    stored.clear()
    searched.length = 0
  })

  it('also analyzes the position a taken-back move led to', async () => {
    await run()
    expect(searched).toEqual(['', 'e2e4', 'e2e4 e7e5', 'e2e4 e7e5 g1f3', 'e2e4 e7e5 d1h5'])
    expect(missingTries(game, stored.get('g')!)).toEqual([])
  })

  it('does not search a position again that was set aside', async () => {
    stored.set('g', trimAnalysis(full, OLD, game.moves))
    await run()
    expect(searched).toEqual(['e2e4 e7e5 g1f3'])
  })

  it('needs nothing extra without take-backs', () => {
    expect(missingTries({ ...game, takebacks: undefined }, NO_ANALYSIS)).toEqual([])
  })
})
