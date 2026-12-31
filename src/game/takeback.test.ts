import { describe, expect, it } from 'vitest'
import {
  canUndo,
  EMPTY_LINE,
  firstTries,
  playMove,
  redo,
  takenBackLines,
  undo,
  type PlayLine,
} from './takeback'

const line = (moves: string): PlayLine => ({ ...EMPTY_LINE, moves: moves.split(' ') })
const text = (moves: string[]) => moves.join(' ')

describe('undo and redo', () => {
  it("takes back the user's move with the reply, as far as the start, and redoes it", () => {
    const start = line('e2e4 e7e5 g1f3 b8c6')
    const once = undo(start, 'w')
    expect(text(once.moves)).toBe('e2e4 e7e5')
    const twice = undo(once, 'w')
    expect(twice.moves).toEqual([])
    expect(canUndo(twice.moves, 'w')).toBe(false)
    expect(undo(twice, 'w')).toBe(twice)

    expect(text(redo(twice).moves)).toBe('e2e4 e7e5')
    expect(text(redo(redo(twice)).moves)).toBe(text(start.moves))
    expect(redo(redo(redo(twice)))).toEqual(redo(redo(twice)))
  })

  it('takes back only the move still waiting for a reply', () => {
    const waiting = line('e2e4 e7e5 g1f3')
    const undone = undo(waiting, 'w')
    expect(text(undone.moves)).toBe('e2e4 e7e5')
    expect(text(redo(undone).moves)).toBe('e2e4 e7e5 g1f3')
  })

  it("leaves the engine's first move in place when the user is Black", () => {
    expect(canUndo(['e2e4'], 'b')).toBe(false)
    const undone = undo(line('e2e4 e7e5 g1f3'), 'b')
    expect(text(undone.moves)).toBe('e2e4')
    expect(text(redo(undone).moves)).toBe('e2e4 e7e5 g1f3')
  })

  it('drops redo after a new move but keeps the record of what was taken back', () => {
    const next = playMove(undo(line('e2e4 e7e5 d1h5 b8c6'), 'w'), 'g1f3')
    expect(next.ahead).toEqual([])
    expect(next.takebacks).toEqual([{ from: 2, moves: ['e2e4', 'e7e5', 'd1h5', 'b8c6'] }])
  })

  it('does not record the same take-back twice', () => {
    const undone = undo(line('e2e4 e7e5'), 'w')
    expect(undo(redo(undone), 'w').takebacks).toHaveLength(1)
  })
})

describe('first tries', () => {
  it('keeps the first move tried in each position', () => {
    let game = undo(line('e2e4 e7e5 d1h5 b8c6'), 'w')
    game = undo(playMove(game, 'f1c4'), 'w')
    game = playMove(game, 'g1f3')
    const played = { color: 'w' as const, ...game }
    expect(firstTries(played).map(text)).toEqual(['e2e4', 'e2e4 e7e5 d1h5'])
    expect(takenBackLines(played).map(text)).toEqual(['e2e4 e7e5 d1h5', 'e2e4 e7e5 f1c4'])
  })

  it('does not count a move that was redone as taken back', () => {
    const played = { color: 'w' as const, ...redo(undo(line('e2e4 e7e5'), 'w')) }
    expect(takenBackLines(played)).toEqual([])
    expect(firstTries(played).map(text)).toEqual(['e2e4'])
  })
})
