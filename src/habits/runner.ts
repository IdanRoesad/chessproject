import type { SavedGame } from '../game/record'
import { coverage, covered, DRAFT_ID, fingerprint, type GameHabits, type HabitRun, type SavedSummary } from './runs'

export interface RunDeps {
  /** Analyzes one game (reusing what is stored) and counts its habits. Null if it was stopped. */
  analyze(game: SavedGame, signal: AbortSignal): Promise<GameHabits | null>
  /** Keeps a run in progress, so that closing the app loses only the game being analyzed. */
  saveDraft(draft: HabitRun): Promise<void>
  /** Stores the finished run and removes the draft, together. */
  commit(run: HabitRun): Promise<void>
  /** Asks the AI to summarize a finished run. Optional, and allowed to fail. */
  summarize?(run: HabitRun): Promise<SavedSummary | null>
  now?(): number
  newId?(): string
}

export interface RunOptions {
  games: SavedGame[]
  /** The latest saved result. `update` builds on it. */
  previous: HabitRun | null
  /** An earlier run that was stopped, to carry on from if it is the same kind. */
  draft: HabitRun | null
  mode: 'update' | 'full'
  signal: AbortSignal
  onProgress?(done: number, total: number): void
}

export type RunOutcome =
  | { status: 'done'; run: HabitRun; summaryError?: string }
  | { status: 'cancelled'; draft: HabitRun }
  | { status: 'failed'; draft: HabitRun; error: string }

/**
 * Builds a new analysis. An `update` keeps the results of games that have not
 * changed and analyzes only the others; `full` counts every game again. Nothing
 * that is saved already is touched until the whole run has finished: until
 * then, progress is kept in a draft beside it.
 */
export async function runAnalysis(
  { games, previous, draft, mode, signal, onProgress }: RunOptions,
  deps: RunDeps,
): Promise<RunOutcome> {
  const now = deps.now ?? Date.now
  const newId = deps.newId ?? (() => crypto.randomUUID())
  const kind = mode === 'update' && previous ? 'update' : 'full'

  // What is already counted: the saved result for an update, and a stopped run of the same kind.
  const scans: Record<string, GameHabits> = {}
  const keep = (run: HabitRun | null) => {
    for (const game of games) {
      const have = run?.games.find((g) => g.id === game.id)
      if (have?.fingerprint === fingerprint(game) && run?.scans[game.id]) scans[game.id] = run.scans[game.id]
    }
  }
  if (kind === 'update') keep(previous)
  if (draft?.kind === kind) keep(draft)

  const todo = games.filter((game) => !scans[game.id])
  if (kind === 'update' && previous) {
    // Games the result has never seen first, so that a stopped run keeps the newest news.
    const { fresh, changed } = coverage(previous, games)
    const order = new Set([...fresh, ...changed].map((g) => g.id))
    todo.sort((a, b) => Number(order.has(b.id)) - Number(order.has(a.id)))
  }

  const snapshot = (status: HabitRun['status']): HabitRun => ({
    id: status === 'draft' ? DRAFT_ID : newId(),
    status,
    createdAt: now(),
    kind,
    games: games.filter((g) => scans[g.id]).map(covered),
    total: games.length,
    scans: { ...scans },
    summaries: {},
  })

  const total = todo.length
  let done = 0
  onProgress?.(done, total)
  for (const game of todo) {
    if (signal.aborted) break
    try {
      const habits = await deps.analyze(game, signal)
      // A game stopped halfway has no result to keep.
      if (!habits || signal.aborted) break
      scans[game.id] = habits
    } catch (reason) {
      if (signal.aborted) break
      const draft = snapshot('draft')
      await deps.saveDraft(draft)
      return { status: 'failed', draft, error: reason instanceof Error ? reason.message : String(reason) }
    }
    await deps.saveDraft(snapshot('draft'))
    onProgress?.(++done, total)
  }
  if (signal.aborted) {
    const draft = snapshot('draft')
    await deps.saveDraft(draft)
    return { status: 'cancelled', draft }
  }

  const run = snapshot('done')
  let summaryError: string | undefined
  try {
    const summary = await deps.summarize?.(run)
    if (summary) run.summaries[summary.style] = summary
  } catch (reason) {
    summaryError = reason instanceof Error ? reason.message : String(reason)
  }
  await deps.commit(run)
  return { status: 'done', run, summaryError }
}
