import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import { analyzeBoard } from '../analysis/board'
import { moveFacts } from '../facts/moveFacts'
import type { SavedGame } from '../game/record'
import { closeDatabase, deletePosition, listGames, listPositions, saveGame, savePosition } from '../storage/db'
import { newPosition, DEFAULT_NAME } from './saved'

afterEach(closeDatabase)

const game: SavedGame = { id: 'g1', createdAt: 1, color: 'w', rating: 1500, moves: ['e2e4'], resigned: false }

describe('saved positions', () => {
  it('are saved, renamed and deleted apart from games', async () => {
    await saveGame(game)
    const fields = { name: 'Rook ending', notes: 'Lucena?', start: '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', moves: ['e2e4'], shown: 1 }
    const first = newPosition(fields, 'p1', 10)
    await savePosition(first)
    await savePosition(newPosition({ ...fields, name: 'Later' }, 'p2', 20))

    // Newest first, and games do not see them.
    expect((await listPositions()).map((p) => p.id)).toEqual(['p2', 'p1'])
    expect((await listGames()).map((g) => g.id)).toEqual(['g1'])

    await savePosition({ ...first, name: 'Renamed' })
    expect((await listPositions()).find((p) => p.id === 'p1')).toMatchObject({ name: 'Renamed', notes: 'Lucena?', moves: ['e2e4'] })

    await deletePosition('p1')
    expect((await listPositions()).map((p) => p.id)).toEqual(['p2'])
    expect(await listGames()).toHaveLength(1)
  })

  it('never has an empty name', () => {
    expect(newPosition({ name: '   ', notes: '', start: '', moves: [], shown: 0 }).name).toBe(DEFAULT_NAME)
  })
})

describe('analysis from a custom position', () => {
  const fen = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1'

  it('tells the engine where the moves start and shows nothing for a finished game', async () => {
    const asked: unknown[] = []
    const engine = {
      search: async (request: { start?: string }) => {
        asked.push(request.start)
        return { bestMove: 'e2e4', candidates: [{ move: 'e2e4', score: 30, multipv: 1, depth: 18, pv: ['e2e4', 'e8d8'] }] }
      },
    }
    const found = await analyzeBoard(engine, [], fen)
    expect(asked).toEqual([fen])
    expect(found.lines[0]).toMatchObject({ move: 'e2e4', score: 30 })

    const mate = await analyzeBoard(engine, [], '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')
    expect(mate.lines).toEqual([])
    expect(asked).toHaveLength(1)
  })

  it('explains a move from the position, not from the usual start', () => {
    const before = { score: 100, best: 'e2e4', pv: ['e2e4', 'e8d8'] }
    const after = { score: -100, best: 'e8d8', pv: ['e8d8'] }
    const facts = moveFacts(['e2e4'], 0, before, after, 'best', fen)
    expect(facts.fen).toBe(fen)
    expect(facts.played).toBe('e4')
    expect(facts.mover).toBe('w')
  })
})
