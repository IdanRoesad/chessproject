import { gradeGame, gradeMove, type MoveGrade, type PositionEval, type Quality } from '../analysis/grade'
import { evalAt, missingTries, type Analysis } from '../analysis/stored'
import { MATE_SCORE } from '../engine/uciParse'
import { sayMove, type Voice } from '../explain/notation'
import { explain, type Reason } from '../explain/templates'
import { moveFacts, type Fact, type MoveFacts } from '../facts/moveFacts'
import { OPENING_MOVES } from '../facts/positional'
import type { SavedGame } from '../game/record'
import { replay } from '../game/rules'
import { firstTries, isStartOf, sharedLength, takenBackLines } from '../game/takeback'

/**
 * The patterns that are counted. Tentative ones are contrasts with the engine's
 * move that were not shown to be why it was better.
 */
export const PATTERNS = {
  allowsMate: { title: 'Allowing a forced mate', tentative: false },
  hanging: { title: 'Leaving pieces to be taken', tentative: false },
  allowsTactic: { title: 'Walking into double attacks (forks), pins and skewers', tentative: false },
  losesMaterial: { title: 'Losing pieces over several moves', tentative: false },
  missedMate: { title: 'Missing a forced mate', tentative: false },
  missedCapture: { title: 'Missing a piece that could be won', tentative: false },
  missedTactic: { title: 'Missing a double attack (fork), pin or skewer', tentative: false },
  missedMaterial: { title: 'Missing a way to win pieces over several moves', tentative: false },
  development: { title: 'Being slow to bring pieces out or castle', tentative: true },
  kingSafety: { title: 'Making your own king less safe', tentative: true },
  center: { title: 'Giving up the middle of the board', tentative: true },
}

export type PatternKind = keyof typeof PATTERNS

export interface Occurrence {
  kind: PatternKind
  gameId: string
  createdAt: number
  /** Index of the move in the game. */
  index: number
  /** Where to open the replay to see it. */
  ply: number
  /** The move is no longer in the game. */
  takenBack: boolean
  played: string
  quality: Quality
  /** Points of winning chance the move gave up. */
  drop: number
  /** What was detected: one fact, among the reasons or the contrasts. */
  facts: MoveFacts
  list: 'reasons' | 'notes'
  at: number
}

/** The detected sentence for one occurrence, written for the user. */
export function occurrenceDetail({ facts, list, at }: Occurrence, voice: Voice): Reason {
  const own: Voice = { ...voice, viewer: facts.mover }
  const text = explain(facts, own)
  if (list === 'reasons') return text.reasons[at]
  const preferred = sayMove(facts.fen, facts.best!, own, { capital: true })
  return { text: `The computer preferred: ${preferred}. ${text.notes[at]}` }
}

interface Tally {
  moves: number
  weak: number
}

/** What was counted in the user's own moves of one game. */
export interface GameScan {
  gameId: string
  opening: Tally
  later: Tally
  /** Weak moves with no detected cause. */
  unexplained: number
  found: Occurrence[]
}

export const isAnalyzed = (game: SavedGame, analysis: Analysis) =>
  analysis.positions.length > game.moves.length && !missingTries(game, analysis).length

const isWeak = (quality: Quality) => quality !== 'best' && quality !== 'good'

/** Each pattern the move shows, with the position of its fact among `reasons` or `notes`. */
function patternsIn({ problems, missed, differences }: MoveFacts) {
  const reasons: Fact[] = [...problems, ...missed]
  const has = (...kinds: Fact['kind'][]) => reasons.some((f) => kinds.includes(f.kind))

  const kindOf = (fact: Fact): PatternKind | null => {
    switch (fact.kind) {
      case 'allowsMate':
      case 'allowsTactic':
      case 'missedMate':
        return fact.kind
      case 'leavesHanging':
        return 'hanging'
      case 'takesHanging':
        return 'missedCapture'
      case 'tactic':
        return 'missedTactic'
      // Material is only its own pattern when nothing more specific explains it.
      case 'losesMaterial':
        return has('leavesHanging', 'allowsTactic') ? null : 'losesMaterial'
      case 'winsMaterial':
        return has('takesHanging', 'tactic') ? null : 'missedMaterial'
      default:
        return null
    }
  }
  const contrastOf = (fact: Fact): PatternKind | null => {
    switch (fact.kind) {
      case 'develops':
      case 'castles':
        return 'development'
      case 'losesCastling':
      case 'weakensShield':
        return 'kingSafety'
      case 'center':
        return 'center'
      default:
        return null
    }
  }

  const found = new Map<PatternKind, { list: 'reasons' | 'notes'; at: number }>()
  const add = (kind: PatternKind | null, list: 'reasons' | 'notes', at: number) => {
    if (kind && !found.has(kind)) found.set(kind, { list, at })
  }
  reasons.forEach((fact, at) => add(kindOf(fact), 'reasons', at))
  differences.forEach((fact, at) => add(contrastOf(fact), 'notes', at))
  return found
}

const emptyScan = (gameId: string): GameScan => ({
  gameId,
  opening: { moves: 0, weak: 0 },
  later: { moves: 0, weak: 0 },
  unexplained: 0,
  found: [],
})

/** Counts one move of the user: the last of `line`, which may have left the game. */
function scanMove(
  scan: GameScan,
  game: SavedGame,
  line: string[],
  before: PositionEval,
  after: PositionEval,
  grade: MoveGrade,
) {
  const index = line.length - 1
  const weak = isWeak(grade.quality)
  const phase = Math.floor(index / 2) < OPENING_MOVES ? scan.opening : scan.later
  phase.moves++
  if (weak) phase.weak++
  // Collecting facts is slow, and a sound move can only matter here if it passed up a mate.
  if (!weak && before.score <= MATE_SCORE - 1000) return

  const facts = moveFacts(line, index, before, after, grade.quality)
  if (weak && !facts.problems.length && !facts.missed.length) scan.unexplained++
  const takenBack = !isStartOf(line, game.moves)
  for (const [kind, { list, at }] of patternsIn(facts)) {
    scan.found.push({
      kind,
      gameId: game.id,
      createdAt: game.createdAt,
      index,
      // A taken-back move is not on the board, so open just before the game went another way.
      ply: takenBack ? Math.min(sharedLength(line, game.moves), index) : index + 1,
      takenBack,
      played: facts.played,
      quality: grade.quality,
      drop: Math.max(0, grade.before - grade.after),
      facts,
      list,
      at,
    })
  }
}

/** Counts the moves that are in the game now. */
export function scanGame(game: SavedGame, positions: PositionEval[]): GameScan {
  const scan = emptyScan(game.id)
  const first = game.color === 'w' ? 0 : 1
  gradeGame(game.moves, positions).forEach((grade, index) => {
    if (index % 2 !== first) return
    scanMove(scan, game, game.moves.slice(0, index + 1), positions[index], positions[index + 1], grade)
  })
  return scan
}

/** Grades the last move of `line`, or null if it has not been analyzed. */
function judge(game: SavedGame, analysis: Analysis, line: string[]) {
  const before = evalAt(analysis, game.moves, line.slice(0, -1))
  const after = evalAt(analysis, game.moves, line)
  return before && after ? { before, after, grade: gradeMove(line[line.length - 1], before, after) } : null
}

/** Counts the first move tried in every position, whether or not it was taken back. */
export function scanTries(game: SavedGame, analysis: Analysis): GameScan {
  const scan = emptyScan(game.id)
  for (const line of firstTries(game)) {
    const judged = judge(game, analysis, line)
    if (judged) scanMove(scan, game, line, judged.before, judged.after, judged.grade)
  }
  return scan
}

export interface TakenBack {
  gameId: string
  index: number
  ply: number
  played: string
  /** Position the move was played in. */
  fen: string
  /** Missing until analyzed. */
  quality?: Quality
}

export function takenBack(game: SavedGame, analysis: Analysis): TakenBack[] {
  return takenBackLines(game).map((line) => {
    const index = line.length - 1
    return {
      gameId: game.id,
      index,
      ply: Math.min(sharedLength(line, game.moves), index),
      played: replay(line).history()[index],
      fen: replay(line.slice(0, index)).fen(),
      quality: judge(game, analysis, line)?.grade.quality,
    }
  })
}

export interface Pattern {
  kind: PatternKind
  title: string
  tentative: boolean
  /** Moves showing the pattern, and games it appeared in. */
  count: number
  games: number
  /** Seen in two or more games, or twice when there is only one game. */
  recurring: boolean
  /** The costliest cases first. */
  examples: Occurrence[]
}

export interface HabitReport {
  games: number
  opening: Tally
  later: Tally
  unexplained: number
  patterns: Pattern[]
}

const EXAMPLES = 3

export function habitReport(scans: GameScan[]): HabitReport {
  const sum = (pick: (scan: GameScan) => number) => scans.reduce((total, scan) => total + pick(scan), 0)
  const all = scans.flatMap((scan) => scan.found)

  const patterns = (Object.keys(PATTERNS) as PatternKind[]).flatMap((kind): Pattern[] => {
    const cases = all.filter((o) => o.kind === kind)
    if (!cases.length) return []
    const games = new Set(cases.map((o) => o.gameId)).size
    return [
      {
        kind,
        ...PATTERNS[kind],
        count: cases.length,
        games,
        recurring: scans.length > 1 ? games > 1 : cases.length > 1,
        examples: cases.sort((a, b) => b.drop - a.drop).slice(0, EXAMPLES),
      },
    ]
  })

  return {
    games: scans.length,
    opening: { moves: sum((s) => s.opening.moves), weak: sum((s) => s.opening.weak) },
    later: { moves: sum((s) => s.later.moves), weak: sum((s) => s.later.weak) },
    unexplained: sum((s) => s.unexplained),
    // Recurring first, then shown causes before contrasts, then the most frequent.
    patterns: patterns.sort(
      (a, b) =>
        Number(b.recurring) - Number(a.recurring) ||
        Number(a.tentative) - Number(b.tentative) ||
        b.games - a.games ||
        b.count - a.count,
    ),
  }
}
