import { describe, expect, it } from 'vitest'
import type { PositionEval } from '../analysis/grade'
import { MATE_SCORE } from '../engine/uciParse'
import type { SavedGame } from '../game/record'
import { habitReport, occurrenceDetail, scanGame, scanTries, takenBack } from './habits'
import { habitRequest } from './request'

const game = (id: string, moves: string, color: 'w' | 'b' = 'w'): SavedGame => ({
  id,
  createdAt: 0,
  color,
  rating: 1500,
  moves: moves.split(' '),
  resigned: false,
})

const at = (score: number, ...pv: string[]): PositionEval => ({ score, best: pv[0] ?? null, pv })

// 1. e4 e5 2. Qh5 Nc6 3. Qxe5+?? Nxe5: White gives up the queen for a pawn.
const blunder = (id: string) => game(id, 'e2e4 e7e5 d1h5 b8c6 h5e5 c6e5')
const evals = [
  at(30, 'e2e4'),
  at(-30, 'e7e5'),
  at(30, 'd1h5'),
  at(-30, 'b8c6'),
  at(30, 'f1c4', 'g8f6'),
  at(800, 'c6e5', 'd2d4'),
  at(-800, 'd2d4'),
]

describe('scanGame', () => {
  it('counts only the moves of the user', () => {
    const scan = scanGame(blunder('a'), evals)
    expect(scan.opening).toEqual({ moves: 3, weak: 1 })
    expect(scan.found).toMatchObject([{ kind: 'hanging', index: 4, played: 'Qxe5+', quality: 'blunder' }])
    expect(occurrenceDetail(scan.found[0], { style: 'chess' }).text).toContain('Nxe5')
    expect(scanGame(game('b', blunder('a').moves.join(' '), 'b'), evals).found).toEqual([])
  })

  it('counts a mate passed up by a sound move', () => {
    const mate = game('m', 'e2e4')
    const scan = scanGame(mate, [at(MATE_SCORE - 3, 'd2d4'), at(-900, 'e7e5')])
    expect(scan.found.map((o) => o.kind)).toEqual(['missedMate'])
    expect(scan.opening.weak).toBe(0)
  })

  it('counts a weak move with no cause as unexplained', () => {
    const scan = scanGame(game('u', 'a2a3'), [at(30, 'e2e4', 'e7e5'), at(150, 'e7e5')])
    expect(scan.unexplained).toBe(1)
  })
})

describe('taken-back moves', () => {
  // 3. Qxe5+?? was played, taken back, and replaced by 3. Bc4.
  const moves = blunder('t').moves
  const played: SavedGame = {
    ...game('t', 'e2e4 e7e5 d1h5 b8c6 f1c4 g8f6'),
    takebacks: [{ from: 4, moves }],
  }
  const analysis = {
    positions: [...evals.slice(0, 5), at(-30, 'g8f6'), at(30, 'h5f7')],
    tries: { [moves.slice(0, 5).join(' ')]: evals[5] },
  }

  it('counts the first try, which the final moves no longer show', () => {
    expect(scanGame(played, analysis.positions).found).toEqual([])
    const tries = scanTries(played, analysis)
    expect(tries.opening).toEqual({ moves: 3, weak: 1 })
    expect(tries.found).toMatchObject([{ kind: 'hanging', played: 'Qxe5+', takenBack: true, ply: 4 }])
  })

  it('lists what was taken back, with its grade', () => {
    expect(takenBack(played, analysis)).toMatchObject([{ index: 4, played: 'Qxe5+', quality: 'blunder' }])
  })

  it('says in the AI request that the counts are of first tries', () => {
    const report = habitReport([scanTries(played, analysis)])
    expect(habitRequest(report, 'game', true)?.firstTries).toBe(true)
    expect(habitRequest(report, 'game')).not.toHaveProperty('firstTries')
  })
})

describe('habitReport', () => {
  it('calls a pattern recurring only when it shows up in two games', () => {
    const one = habitReport([scanGame(blunder('a'), evals)])
    expect(one.patterns).toMatchObject([{ kind: 'hanging', count: 1, games: 1, recurring: false }])
    const two = habitReport([scanGame(blunder('a'), evals), scanGame(blunder('b'), evals)])
    expect(two.patterns).toMatchObject([{ count: 2, games: 2, recurring: true }])
    expect(two.opening).toEqual({ moves: 6, weak: 2 })
  })
})

describe('habitRequest', () => {
  const scan = scanGame(blunder('a'), evals)

  it('does not ask when nothing recurs across games', () => {
    expect(habitRequest(habitReport([scan, { ...scan, gameId: 'b', found: [] }]), 'all')).toBeNull()
    expect(habitRequest(habitReport([]), 'all')).toBeNull()
  })

  it('sends counts and example sentences', () => {
    const report = habitReport([scan, scanGame(blunder('b'), evals)])
    const request = habitRequest(report, 'all')!
    expect(request.games).toBe(2)
    expect(request.patterns).toMatchObject([{ title: 'Leaving pieces to be taken', count: 2, games: 2 }])
    expect(request.patterns[0].examples[0]).toContain(
      'Move 3, Queen captures the pawn on e5, check (big mistake)',
    )
    const chess = habitRequest(report, 'all', false, { style: 'chess' })!
    expect(chess.patterns[0].examples[0]).toContain('Move 3, Qxe5+ (blunder)')
  })

  it('includes single cases when looking at one game', () => {
    expect(habitRequest(habitReport([scan]), 'game')?.patterns).toHaveLength(1)
  })
})
