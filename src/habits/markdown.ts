import { capital, qualityName, sayMove, stripTags, type Style, type Voice } from '../explain/notation'
import { reasonText } from '../explain/templates'
import { OPENING_MOVES } from '../facts/positional'
import { outcomeText, type SavedGame } from '../game/record'
import { occurrenceDetail, PATTERNS, type Occurrence, type PatternKind } from './habits'
import { compareRuns, runReports, type Change, type HabitRun } from './runs'

/** What each habit means, in plain words. */
const MEANING: Record<PatternKind, string> = {
  allowsMate: 'A move of yours let the opponent force checkmate.',
  hanging: 'You left a piece where the opponent could simply take it, or moved one onto such a square.',
  allowsTactic: 'A move of yours let the opponent attack two things at once, or pin or skewer your pieces.',
  losesMaterial: 'Over a few moves you ended up giving away pieces without getting enough back.',
  missedMate: 'You had a forced checkmate and played something else.',
  missedCapture: 'A piece of the opponent could have been taken for free, and you did not take it.',
  missedTactic: 'You could have attacked two things at once, or pinned or skewered a piece, and did not.',
  missedMaterial: 'There was a way to win pieces over a few moves that you did not play.',
  development: 'You made a move that did not bring a piece out or castle when the computer preferred one that did.',
  kingSafety: 'You made your own king less safe where the computer preferred a move that did not.',
  center: 'You gave up control of the middle of the board where the computer preferred to keep it.',
}

/** What to do about each habit. */
const PRACTICE: Record<PatternKind, string> = {
  allowsMate: 'Before every move, list all the checks the opponent could give next, and see where they lead.',
  hanging: 'Before pressing, look at the piece you moved and at each piece left behind: is it protected, and is it attacked?',
  allowsTactic: 'After choosing a move, look at where the opponent’s knights and queen could jump to, and what they would attack.',
  losesMaterial: 'Before a trade, count how many pieces attack and defend the square, and compare what each side gives up.',
  missedMate: 'On every move, check all your checks first, even the ones that look silly.',
  missedCapture: 'Start each turn by asking: has the opponent left anything unprotected?',
  missedTactic: 'Before each move, look for a move that attacks two things at once, and for pieces lined up with the king or queen.',
  missedMaterial: 'When the position is calm, look for a short sequence of captures and checks that wins a piece.',
  development: 'In the first ten moves, bring a new piece out or castle with nearly every move.',
  kingSafety: 'Think twice before moving the pawns in front of your castled king, and castle early.',
  center: 'In the opening, put pawns or pieces on or looking at the four middle squares.',
}

const pad = (n: number) => String(n).padStart(2, '0')

/** `2026-12-20`, in the local time zone. */
export const dateText = (time: number) => {
  const d = new Date(time)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export const markdownFilename = (time: number, all = false) =>
  `habit-analysis${all ? '-history' : ''}-${dateText(time)}.md`

const times = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`)
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

function exampleLine(found: Occurrence, style: Style): string {
  const voice: Voice = { style, preview: true, viewer: found.facts.mover }
  const move = sayMove(found.facts.fen, found.played, voice, { capital: true })
  const quality = qualityName(found.quality, style).toLowerCase()
  const detail = capital(reasonText(occurrenceDetail(found, voice), style))
  const taken = found.takenBack ? ', taken back' : ''
  return stripTags(`Move ${Math.floor(found.index / 2) + 1}, ${move} (${quality}${taken}), game of ${dateText(found.createdAt)}: ${detail}`)
}

const percent = (x: number) => `${Math.round(x * 100)}%`

function changeLine({ title, trend, before, now, unit }: Change): string {
  const show = (x: number) => (unit === 'of moves' ? percent(x) : x.toFixed(1))
  const label = { better: 'Better', worse: 'Worse', same: 'About the same', new: 'New', gone: 'Gone' }[trend]
  const detail =
    trend === 'new'
      ? `now ${show(now)} ${unit}`
      : trend === 'gone'
        ? `was ${show(before)} ${unit}`
        : `${show(before)} → ${show(now)} ${unit}`
  return `- **${label}:** ${title} (${detail})`
}

interface Options {
  style: Style
  /** Saved games, to describe the ones the analysis covered. */
  games: SavedGame[]
  /** The analysis before this one, for the progress section. */
  previous?: HabitRun | null
}

/** One analysis as a document that can be read on its own. */
export function habitMarkdown(run: HabitRun, { style, games, previous = null }: Options): string {
  const { final } = runReports(run)
  const out: string[] = []
  const summary = run.summaries[style] ?? Object.values(run.summaries)[0]

  out.push(`# Habit analysis, ${dateText(run.createdAt)}`, '')
  out.push(`- **Date:** ${dateText(run.createdAt)}`)
  const dates = run.games.map((g) => g.createdAt).sort((a, b) => a - b)
  out.push(
    `- **Games covered:** ${run.games.length}` +
      (dates.length ? ` (played ${dateText(dates[0])}${dateText(dates[0]) === dateText(dates[dates.length - 1]) ? '' : ` to ${dateText(dates[dates.length - 1])}`})` : ''),
  )
  out.push(`- **Moves written:** ${style === 'chess' ? 'in chess notation' : 'in plain language'}`)
  out.push('- **How it was made:** the computer (Stockfish) judged your moves, and the app detected the reasons.')
  if (summary?.ai) out.push(`- **AI summary written by:** ${summary.ai.replace(':', ', model ')}`)
  out.push('')

  out.push('## Summary', '')
  if (!run.games.length) {
    out.push('No games were analyzed.', '')
  } else {
    if (summary) {
      const note = summary.style === style ? '' : ` (written in ${summary.style === 'chess' ? 'chess notation' : 'plain language'})`
      out.push(`${stripTags(summary.text)}${note}`, '')
    }
    out.push(
      `Mistakes of any size: ${final.opening.weak} of ${plural(final.opening.moves, 'move')} in the first ${OPENING_MOVES}` +
        (final.later.moves ? `, ${final.later.weak} of ${plural(final.later.moves, 'move')} after that.` : '.'),
    )
    if (final.unexplained) out.push(`No clear reason was detected for ${final.unexplained} of them, so they may not appear below.`)
    if (final.games < 5) out.push(`Only ${plural(final.games, 'analyzed game')}: too few to be sure of a habit.`)
    out.push('')
  }

  out.push('## Your habits', '')
  if (!final.patterns.length) out.push('No patterns were detected.', '')
  const recurring = final.patterns.filter((p) => p.recurring)
  final.patterns.forEach((pattern, i) => {
    out.push(`### ${i + 1}. ${pattern.title}`, '')
    out.push(
      `Seen ${times(pattern.count)} in ${pattern.games} of ${final.games} ${final.games === 1 ? 'game' : 'games'}` +
        (pattern.recurring ? ', so it is a repeating habit.' : ', so it may be a one-off.'),
    )
    out.push(MEANING[pattern.kind] + (pattern.tentative ? ' This differs from the computer’s choice, but was not shown to be the reason.' : ''), '')
    out.push('Examples:')
    for (const example of pattern.examples.slice(0, 3)) out.push(`- ${exampleLine(example, style)}`)
    out.push('')
  })

  out.push('## What to practice', '')
  const focus = (recurring.length ? recurring : final.patterns).slice(0, 3)
  if (!focus.length) out.push('Nothing stands out yet. Keep playing and analyze again.', '')
  focus.forEach((pattern, i) => out.push(`${i + 1}. **${PATTERNS[pattern.kind].title}.** ${PRACTICE[pattern.kind]}`))
  if (focus.length) out.push('')

  out.push('## Progress since the previous analysis', '')
  if (!previous) {
    out.push('This is the first saved analysis, so there is nothing to compare with yet.', '')
  } else {
    out.push(
      `Compared with the analysis of ${dateText(previous.createdAt)} (${plural(previous.games.length, 'game')}). Counts are per game and mistakes are a share of moves, so the two can be compared even though they cover different games.`,
      '',
    )
    const changes = compareRuns(previous, run)
    out.push(...(changes.length ? changes.map(changeLine) : ['Nothing to compare.']), '')
  }

  out.push('## Games covered', '')
  const byId = new Map(games.map((g) => [g.id, g]))
  const ordered = [...run.games].sort((a, b) => a.createdAt - b.createdAt)
  for (const covered of ordered) {
    const game = byId.get(covered.id)
    out.push(
      game
        ? `- ${dateText(covered.createdAt)}: as ${game.color === 'w' ? 'White' : 'Black'} against ${game.imported ? game.imported.opponent : `a computer of about ${game.rating}`}, ${outcomeText(game).toLowerCase()}, ${plural(Math.ceil(game.moves.length / 2), 'move')}`
        : `- ${dateText(covered.createdAt)}: a game that has since been deleted`,
    )
  }
  out.push('')
  return out.join('\n')
}

/** Every saved analysis, newest first, each compared with the one before it. */
export function historyMarkdown(runs: HabitRun[], options: Omit<Options, 'previous'>): string {
  const newestFirst = [...runs].sort((a, b) => b.createdAt - a.createdAt)
  const parts = newestFirst.map((run, i) => habitMarkdown(run, { ...options, previous: newestFirst[i + 1] ?? null }))
  return [`# Habit analysis history`, '', `${plural(runs.length, 'analysis')}, newest first.`, '', parts.join('\n---\n\n')].join('\n')
}
