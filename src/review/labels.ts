import type { Chess } from 'chess.js'
import { gradeMove, winChance, type MoveGrade } from '../analysis/grade'
import { hangingPieces, other, VALUE } from '../facts/board'
import { replay } from '../game/rules'
import { bookPlies } from './book'
import type { ReviewRun } from './review'
import { materialGivenUp, offered } from './sacrifice'
import { REVIEW_SETTINGS } from './settings'

export const LABELS = {
  brilliant: { name: 'Brilliant', icon: '!!', color: '#0f9d9a' },
  great: { name: 'Great', icon: '!', color: '#2f6fc4' },
  best: { name: 'Best', icon: '★', color: '#2f8f5b' },
  excellent: { name: 'Excellent', icon: '✓✓', color: '#4a9d4a' },
  good: { name: 'Good', icon: '✓', color: '#656d76' },
  book: { name: 'Book', icon: '📖', color: '#8a6d4b' },
  forced: { name: 'Forced', icon: '□', color: '#7a7f86' },
  inaccuracy: { name: 'Inaccuracy', icon: '?!', color: '#9a7400' },
  mistake: { name: 'Mistake', icon: '?', color: '#c4600a' },
  blunder: { name: 'Blunder', icon: '??', color: '#b3261e' },
}

export type Label = keyof typeof LABELS

export const LABEL_ORDER = Object.keys(LABELS) as Label[]

/** One test a Great or Brilliant move passed. */
export interface Check {
  passed: boolean
  text: string
}

export interface Judged {
  label: Label
  grade: MoveGrade
  /** Points of winning chance given up. */
  drop: number
  /** How the label was decided. */
  why: string
  /** Every test behind a Great or Brilliant label. */
  checks?: Check[]
}

const PIECES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' }
const pct = (x: number) => `${Math.round(x)}%`
const points = (x: number) => `${Math.round(x * 10) / 10} ${Math.round(x * 10) === 10 ? 'point' : 'points'}`

type Outcome = 'winning' | 'level' | 'losing'
const outcomeOf = (chance: number): Outcome =>
  chance >= REVIEW_SETTINGS.great.winningFrom
    ? 'winning'
    : chance <= REVIEW_SETTINGS.great.losingBelow
      ? 'losing'
      : 'level'
const RANK: Record<Outcome, number> = { losing: 0, level: 1, winning: 2 }

interface Context {
  chess: Chess
  move: string
  grade: MoveGrade
  drop: number
  run: ReviewRun
  index: number
}

function brilliantChecks({ chess, move, grade, drop, run, index }: Context): Check[] | null {
  const rules = REVIEW_SETTINGS.brilliant
  const offer = offered(chess, move)
  const accepted = run.accepted[index]
  if (!offer || offer.points < rules.minSacrifice || !accepted) return null
  const position = run.positions[index]
  const isBest = move === position.best
  // The winning chance to be had without this move.
  const without = isBest ? (position.second ? winChance(position.second.score) : 0) : grade.before
  const given = materialGivenUp(chess, move, offer.capture, accepted.pv)
  return [
    {
      passed: true,
      text: `Sacrifice: the ${PIECES[offer.piece]} on ${offer.square} can be taken, giving up ${offer.points} points of material.`,
    },
    {
      passed: given >= rules.minSacrifice,
      text: `The material is not won straight back: ${Math.max(0, given)} points down along the expected line after it is taken (needs ${rules.minSacrifice}).`,
    },
    {
      passed: drop <= rules.maxDrop,
      text: isBest
        ? "It is the computer's best move."
        : `Near best: ${points(drop)} behind the best move (limit ${rules.maxDrop}).`,
    },
    {
      passed: without < rules.alreadyWon,
      text: `Not already won: without this move the winning chance was ${pct(without)} (must be under ${rules.alreadyWon}%).`,
    },
    {
      passed: grade.after >= rules.minAfter,
      text: `Still sound: the winning chance afterwards is ${pct(grade.after)} (needs ${rules.minAfter}%).`,
    },
  ]
}

function greatChecks({ chess, move, grade, run, index }: Context): Check[] | null {
  const rules = REVIEW_SETTINGS.great
  const position = run.positions[index]
  if (move !== position.best || !position.second) return null
  const next = winChance(position.second.score)
  const gap = grade.before - next
  const held = outcomeOf(grade.before)
  const otherwise = outcomeOf(next)
  const changes = RANK[held] > RANK[otherwise]
  // Holding on in a position that stays lost is not what this label is for.
  if (held === 'losing' || !(gap >= rules.onlyMoveGap || (changes && gap >= rules.outcomeGap))) return null

  const made = chess.move({ from: move.slice(0, 2), to: move.slice(2, 4), promotion: move.slice(4) || undefined })
  chess.undo()
  const last = chess.history({ verbose: true }).at(-1)
  const recapture = Boolean(last?.captured && made.captured && made.to === last.to)
  const free =
    made.captured !== undefined &&
    VALUE[made.captured] >= VALUE.n &&
    hangingPieces(chess, other(made.color)).some((p) => p.square === made.to && !p.defended)
  return [
    { passed: true, text: "It is the computer's best move." },
    {
      passed: true,
      text: `Only move: the next best gives ${pct(next)} instead of ${pct(grade.before)}, ${points(gap)} worse.`,
    },
    ...(changes
      ? [{ passed: true, text: `It keeps a ${held} position; any other move leaves it ${otherwise}.` }]
      : []),
    { passed: !recapture && !free, text: 'Not an obvious capture (taking back, or taking an unprotected piece).' },
  ]
}

const passes = (checks: Check[] | null): checks is Check[] => checks !== null && checks.every((c) => c.passed)

/** Labels every move that has both surrounding positions analyzed. */
export function labelGame(start: string, moves: string[], run: ReviewRun): Judged[] {
  const thresholds = REVIEW_SETTINGS.drop
  const inBook = bookPlies(start, moves)
  const chess = replay([], start)
  const judged: Judged[] = []

  for (let index = 0; index < moves.length && index + 1 < run.positions.length; index++) {
    const move = moves[index]
    const before = run.positions[index]
    const grade = gradeMove(move, before, run.positions[index + 1])
    const drop = Math.max(0, grade.before - grade.after)
    const legal = chess.moves().length
    const context = { chess, move, grade, drop, run, index }
    const isBest = grade.quality === 'best'
    const lost = `${points(drop)} of winning chance lost (${pct(grade.before)} → ${pct(grade.after)})`

    const decide = (): Pick<Judged, 'label' | 'why' | 'checks'> => {
      if (legal === 1) return { label: 'forced', why: 'It was the only legal move.' }
      if (index < inBook && drop < thresholds.inaccuracy) return { label: 'book', why: 'A known opening position.' }
      const brilliant = brilliantChecks(context)
      if (passes(brilliant)) return { label: 'brilliant', why: 'A sound sacrifice.', checks: brilliant }
      const great = greatChecks(context)
      if (passes(great)) return { label: 'great', why: 'The only move that was good enough.', checks: great }
      if (isBest) return { label: 'best', why: "The computer's own choice, or a mate." }
      if (drop < thresholds.excellent) return { label: 'excellent', why: `${lost}: under ${thresholds.excellent}.` }
      if (drop < thresholds.inaccuracy) return { label: 'good', why: `${lost}: under ${thresholds.inaccuracy}.` }
      const label = drop >= thresholds.blunder ? 'blunder' : drop >= thresholds.mistake ? 'mistake' : 'inaccuracy'
      return { label, why: `${lost}: ${thresholds[label]} or more.` }
    }

    judged.push({ ...decide(), grade, drop })
    chess.move({ from: move.slice(0, 2), to: move.slice(2, 4), promotion: move.slice(4) || undefined })
  }
  return judged
}

/** Accuracy of one move from the points it lost (Lichess's curve). */
export const moveAccuracy = (drop: number) =>
  Math.min(100, Math.max(0, 103.1668 * Math.exp(-0.04354 * drop) - 3.1669))

export interface SideSummary {
  counts: Record<Label, number>
  /** Average move accuracy, or null with no moves. */
  accuracy: number | null
}

/** Counts per side. `blackFirst` when the game began with Black to move. */
export function summarize(judged: Judged[], blackFirst: boolean): { w: SideSummary; b: SideSummary } {
  const side = (parity: number): SideSummary => {
    const own = judged.filter((_, i) => i % 2 === parity)
    return {
      counts: Object.fromEntries(
        LABEL_ORDER.map((label) => [label, own.filter((j) => j.label === label).length]),
      ) as Record<Label, number>,
      accuracy: own.length ? own.reduce((sum, j) => sum + moveAccuracy(j.drop), 0) / own.length : null,
    }
  }
  return { w: side(blackFirst ? 1 : 0), b: side(blackFirst ? 0 : 1) }
}
