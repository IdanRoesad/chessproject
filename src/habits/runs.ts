import type { Style } from '../explain/notation'
import type { SavedGame } from '../game/record'
import { habitReport, PATTERNS, type GameScan, type HabitReport, type PatternKind, type TakenBack } from './habits'

/** Everything counted in one game. */
export interface GameHabits {
  final: GameScan
  tries: GameScan
  takenBack: TakenBack[]
}

/** A game an analysis covered. The fingerprint changes when the game's moves do. */
export interface CoveredGame {
  id: string
  createdAt: number
  fingerprint: string
}

export interface SavedSummary {
  text: string
  /** How moves are written in `text`. */
  style: Style
  /** `provider:model` that wrote it, when known. */
  ai: string | null
}

/**
 * One habit analysis. A `draft` is a run in progress or stopped early: it keeps
 * what has been finished, but is never shown as the latest result.
 */
export interface HabitRun {
  id: string
  status: 'done' | 'draft'
  createdAt: number
  /** `update` only analyzed games added since an earlier result. */
  kind: 'full' | 'update'
  /** Games with a result in `scans`. */
  games: CoveredGame[]
  /** A draft's goal: how many games the finished run will cover. */
  total: number
  scans: Record<string, GameHabits>
  /** The AI summary of the final moves, by the way moves were written in it. */
  summaries: Partial<Record<Style, SavedSummary>>
}

export const DRAFT_ID = 'draft'

/** A short stand-in for a game's moves, so that a game that has changed is noticed. */
export function fingerprint(game: SavedGame): string {
  const text = JSON.stringify([game.color, game.resigned, game.moves, game.takebacks ?? []])
  let hash = 2166136261
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619) >>> 0
  return `${text.length}.${hash.toString(36)}`
}

export const covered = (game: SavedGame): CoveredGame => ({
  id: game.id,
  createdAt: game.createdAt,
  fingerprint: fingerprint(game),
})

export interface Coverage {
  /** Games the result does not cover at all. */
  fresh: SavedGame[]
  /** Covered, but their moves have changed since. */
  changed: SavedGame[]
  /** Covered by the result, but no longer saved. */
  removed: CoveredGame[]
}

/** How the saved games differ from what `run` covered. */
export function coverage(run: HabitRun | null, games: SavedGame[]): Coverage {
  const had = new Map((run?.games ?? []).map((g) => [g.id, g]))
  const fresh: SavedGame[] = []
  const changed: SavedGame[] = []
  for (const game of games) {
    const old = had.get(game.id)
    if (!old) fresh.push(game)
    else if (old.fingerprint !== fingerprint(game)) changed.push(game)
  }
  const current = new Set(games.map((g) => g.id))
  return { fresh, changed, removed: (run?.games ?? []).filter((g) => !current.has(g.id)) }
}

/** The counts of a run: final moves, first tries and take-backs. */
export function runReports(run: HabitRun) {
  const scans = run.games.flatMap((g) => (run.scans[g.id] ? [run.scans[g.id]] : []))
  return {
    final: habitReport(scans.map((s) => s.final)),
    tries: habitReport(scans.map((s) => s.tries)),
    takenBack: scans.flatMap((s) => s.takenBack),
    scans,
  }
}

export type Trend = 'better' | 'worse' | 'same' | 'new' | 'gone'

export interface Change {
  title: string
  trend: Trend
  /** Per game for a pattern, or the share of weak moves, before and now. */
  before: number
  now: number
  unit: 'per game' | 'of moves'
}

/** Below this much change (per game, or as a share of moves) a habit counts as unchanged. */
const SAME_WITHIN = 0.05

const trendOf = (before: number, now: number): Trend =>
  Math.abs(now - before) < SAME_WITHIN ? 'same' : now < before ? 'better' : 'worse'

/**
 * How the habits differ between two analyses. Counts are compared per game and
 * mistakes as a share of moves, since the two may cover different numbers of games.
 */
export function compareRuns(previous: HabitRun, current: HabitRun): Change[] {
  const before = runReports(previous).final
  const now = runReports(current).final
  const share = (t: { moves: number; weak: number }) => (t.moves ? t.weak / t.moves : 0)
  const changes: Change[] = [
    ['Mistakes in the opening', before.opening, now.opening],
    ['Mistakes after the opening', before.later, now.later],
  ].map(([title, a, b]) => {
    const [x, y] = [share(a as HabitReport['opening']), share(b as HabitReport['opening'])]
    return { title: title as string, trend: trendOf(x, y), before: x, now: y, unit: 'of moves' as const }
  })

  const perGame = (report: HabitReport, kind: PatternKind) =>
    report.games ? (report.patterns.find((p) => p.kind === kind)?.count ?? 0) / report.games : 0
  for (const kind of Object.keys(PATTERNS) as PatternKind[]) {
    const [x, y] = [perGame(before, kind), perGame(now, kind)]
    if (!x && !y) continue
    changes.push({
      title: PATTERNS[kind].title,
      trend: !x ? 'new' : !y ? 'gone' : trendOf(x, y),
      before: x,
      now: y,
      unit: 'per game',
    })
  }
  return changes
}
