import { describe, expect, it } from 'vitest'
import type { SearchRequest } from '../engine/uciEngine'
import { advanceMatch, EMPTY_MATCH, rewindMatch, type MatchEngines } from './match'

const LINE = ['e2e4', 'e7e5', 'g1f3']
const nextInLine = (request: SearchRequest) => LINE[request.moves.length] ?? 'b8c6'

const engine = (reply: (request: SearchRequest) => string, seen: SearchRequest[] = []) => ({
  async search(request: SearchRequest) {
    seen.push(request)
    const move = reply(request)
    return { bestMove: move, candidates: [{ move, score: 20, multipv: 1, depth: 15, pv: [move] }] }
  },
})

describe('advanceMatch', () => {
  it('lets each side play at its own rating and keeps one evaluation per position', async () => {
    const white: SearchRequest[] = []
    const black: SearchRequest[] = []
    const analyst: SearchRequest[] = []
    const engines: MatchEngines = {
      white: engine(nextInLine, white),
      black: engine(nextInLine, black),
      analyst: engine(nextInLine, analyst),
    }
    const ratings = { white: 2000, black: 1500 }

    let record = await advanceMatch(engines, ratings, EMPTY_MATCH)
    record = await advanceMatch(engines, ratings, record)

    expect(record.moves).toEqual(['e2e4', 'e7e5'])
    expect(record.choices).toEqual([{ kind: 'limited' }, { kind: 'limited' }])
    expect(record.positions).toHaveLength(3)
    expect(white.map((r) => r.options.UCI_Elo)).toEqual([2000])
    expect(black.map((r) => r.options.UCI_Elo)).toEqual([1500])
    // Each position is analyzed once, at full strength.
    expect(analyst.map((r) => r.moves.length)).toEqual([0, 1, 2])
    expect(analyst.every((r) => r.options.UCI_LimitStrength === false)).toBe(true)
  })

  it('carries on from an earlier position without analyzing it again', async () => {
    const analyst: SearchRequest[] = []
    const player = engine(nextInLine)
    const engines = { white: player, black: player, analyst: engine(nextInLine, analyst) }
    const ratings = { white: 2000, black: 2000 }
    const known = new Map()
    const advance = (from: typeof EMPTY_MATCH) =>
      advanceMatch(engines, ratings, from, undefined, undefined, known)

    const three = await advance(await advance(await advance(EMPTY_MATCH)))
    const back = rewindMatch(three, 1)
    expect(back.moves).toEqual(['e2e4'])
    expect(back.choices).toHaveLength(1)
    expect(back.positions).toEqual(three.positions.slice(0, 2))

    analyst.length = 0
    const again = await advance(back)
    expect(again.moves).toEqual(['e2e4', 'e7e5'])
    expect(again.positions[2]).toBe(three.positions[2])
    expect(analyst).toEqual([])
    expect((await advance(rewindMatch(three, 0))).moves).toEqual(['e2e4'])
  })

  it('rejects an illegal move', async () => {
    const bad = engine(() => 'e2e5')
    const engines = { white: bad, black: bad, analyst: bad }
    await expect(advanceMatch(engines, { white: 2000, black: 2000 }, EMPTY_MATCH)).rejects.toThrow('illegal')
  })
})
