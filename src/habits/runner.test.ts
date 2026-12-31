import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { SavedGame } from '../game/record'
import {
  closeDatabase,
  commitRun,
  deleteRun,
  discardDraft,
  listRuns,
  loadDraft,
  saveDraft,
} from '../storage/db'
import { runAnalysis, type RunDeps } from './runner'
import { coverage, covered, type GameHabits, type HabitRun } from './runs'

const game = (id: string, moves = 'e2e4 e7e5', createdAt = 0): SavedGame => ({
  id,
  createdAt,
  color: 'w',
  rating: 1500,
  moves: moves.split(' '),
  resigned: false,
})

const scan = (gameId: string) => ({ gameId, opening: { moves: 1, weak: 0 }, later: { moves: 0, weak: 0 }, unexplained: 0, found: [] })
const habits = (id: string): GameHabits => ({ final: scan(id), tries: scan(id), takenBack: [] })

function makeRun(games: SavedGame[], createdAt: number, id = `run-${createdAt}`): HabitRun {
  return {
    id,
    status: 'done',
    createdAt,
    kind: 'full',
    games: games.map(covered),
    total: games.length,
    scans: Object.fromEntries(games.map((g) => [g.id, habits(g.id)])),
    summaries: {},
  }
}

/** Deps that use the real (fake-indexeddb) storage and record which games were analyzed. */
function deps(overrides: Partial<RunDeps> = {}) {
  const analyzed: string[] = []
  const all: RunDeps = {
    async analyze(g) {
      analyzed.push(g.id)
      return habits(g.id)
    },
    saveDraft,
    commit: commitRun,
    newId: () => `new-${analyzed.length}`,
    ...overrides,
  }
  return { analyzed, all }
}

const never = new AbortController().signal

async function wipe() {
  for (const run of await listRuns()) await deleteRun(run.id)
  await discardDraft()
}

beforeEach(wipe)
afterEach(wipe)

describe('saved analyses', () => {
  it('survive a restart', async () => {
    const games = [game('a'), game('b')]
    const run = { ...makeRun(games, 1000), summaries: { plain: { text: 'Pieces hang.', style: 'plain' as const, ai: 'gemini:x' } } }
    await commitRun(run)

    await closeDatabase() // the app is closed; the next call opens the database again
    const [again] = await listRuns()
    expect(again).toEqual(run)
    expect(coverage(again, games)).toEqual({ fresh: [], changed: [], removed: [] })
  })

  it('keep a stopped run apart from the saved ones', async () => {
    await commitRun(makeRun([game('a')], 1000))
    await saveDraft({ ...makeRun([game('a'), game('b')], 2000), status: 'draft', total: 3 })
    expect((await listRuns()).map((r) => r.id)).toEqual(['run-1000'])
    expect((await loadDraft())?.games).toHaveLength(2)
  })

  it('can be deleted one by one', async () => {
    await commitRun(makeRun([game('a')], 1000))
    await commitRun(makeRun([game('a')], 2000))
    await deleteRun('run-1000')
    expect((await listRuns()).map((r) => r.id)).toEqual(['run-2000'])
  })
})

describe('update', () => {
  it('analyzes only the new games and keeps the rest of the saved result', async () => {
    const old = [game('a'), game('b')]
    const previous = makeRun(old, 1000)
    await commitRun(previous)
    const games = [game('c', 'd2d4 d7d5', 3), ...old]

    const { analyzed, all } = deps()
    const outcome = await runAnalysis({ games, previous, draft: null, mode: 'update', signal: never }, all)

    expect(analyzed).toEqual(['c'])
    if (outcome.status !== 'done') throw new Error(outcome.status)
    expect(outcome.run.kind).toBe('update')
    expect(outcome.run.games.map((g) => g.id).sort()).toEqual(['a', 'b', 'c'])
    expect(outcome.run.scans.a).toBe(previous.scans.a)
    expect((await listRuns()).map((r) => r.id).sort()).toEqual(['new-1', 'run-1000'])
  })

  it('analyzes a game again when its moves have changed, and drops deleted ones', async () => {
    const previous = makeRun([game('a'), game('b')], 1000)
    const games = [game('a', 'e2e4 e7e5 g1f3 b8c6')]
    const { analyzed, all } = deps()
    const outcome = await runAnalysis({ games, previous, draft: null, mode: 'update', signal: never }, all)
    expect(analyzed).toEqual(['a'])
    if (outcome.status === 'done') expect(outcome.run.games.map((g) => g.id)).toEqual(['a'])
  })

  it('counts everything again on request', async () => {
    const games = [game('a'), game('b')]
    const { analyzed, all } = deps()
    await runAnalysis({ games, previous: makeRun(games, 1000), draft: null, mode: 'full', signal: never }, all)
    expect(analyzed.sort()).toEqual(['a', 'b'])
  })
})

describe('a run that does not finish', () => {
  const games = [game('a'), game('b'), game('c')]

  it('keeps the previous result when it fails, and the finished games in a draft', async () => {
    const previous = makeRun([game('a')], 1000)
    await commitRun(previous)
    const { all } = deps({
      async analyze(g) {
        if (g.id === 'c') throw new Error('Stockfish crashed.')
        return habits(g.id)
      },
    })
    const outcome = await runAnalysis({ games, previous, draft: null, mode: 'update', signal: never }, all)

    expect(outcome).toMatchObject({ status: 'failed', error: 'Stockfish crashed.' })
    expect(await listRuns()).toEqual([previous])
    expect((await loadDraft())?.games.map((g) => g.id)).toEqual(['a', 'b'])
  })

  it('keeps the previous result when it is cancelled, and the progress made', async () => {
    const previous = makeRun([game('a')], 1000)
    await commitRun(previous)
    const stop = new AbortController()
    const { all } = deps({
      async analyze(g) {
        if (g.id === 'c') {
          stop.abort()
          return null
        }
        return habits(g.id)
      },
    })
    const outcome = await runAnalysis({ games, previous, draft: null, mode: 'update', signal: stop.signal }, all)

    expect(outcome.status).toBe('cancelled')
    expect(await listRuns()).toEqual([previous])
    expect((await loadDraft())?.games.map((g) => g.id)).toEqual(['a', 'b'])
  })

  it('carries on from the draft instead of starting over', async () => {
    const previous = makeRun([game('a')], 1000)
    const draft = { ...makeRun([game('b')], 2000), kind: 'update' as const, status: 'draft' as const }
    const { analyzed, all } = deps()
    const outcome = await runAnalysis({ games, previous, draft, mode: 'update', signal: never }, all)
    expect(analyzed).toEqual(['c'])
    expect(outcome.status).toBe('done')
    expect(await loadDraft()).toBeNull()
  })

  it('still saves the analysis when the AI summary fails', async () => {
    const { all } = deps({
      async summarize() {
        throw new Error('The AI server is not running.')
      },
    })
    const outcome = await runAnalysis({ games: [game('a')], previous: null, draft: null, mode: 'full', signal: never }, all)
    expect(outcome).toMatchObject({ status: 'done', summaryError: 'The AI server is not running.' })
    expect(await listRuns()).toHaveLength(1)
  })
})
