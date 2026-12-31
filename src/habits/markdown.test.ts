import { describe, expect, it } from 'vitest'
import type { PositionEval } from '../analysis/grade'
import type { SavedGame } from '../game/record'
import { scanGame } from './habits'
import { habitMarkdown, historyMarkdown, markdownFilename } from './markdown'
import { compareRuns, covered, type HabitRun } from './runs'

const game: SavedGame = {
  id: 'g',
  createdAt: new Date(2026, 11, 3, 12).getTime(),
  color: 'w',
  rating: 1500,
  moves: 'e2e4 e7e5 d1h5 b8c6 h5e5 c6e5'.split(' '),
  resigned: false,
}
const at = (score: number, ...pv: string[]): PositionEval => ({ score, best: pv[0] ?? null, pv })
// 3. Qxe5+?? Nxe5 gives up the queen for a pawn.
const evals = [
  at(30, 'e2e4'),
  at(-30, 'e7e5'),
  at(30, 'd1h5'),
  at(-30, 'b8c6'),
  at(30, 'f1c4', 'g8f6'),
  at(800, 'c6e5', 'd2d4'),
  at(-800, 'd2d4'),
]

function run(createdAt: number, withBlunder = true): HabitRun {
  const scan = scanGame(game, evals)
  const clean = { ...scan, found: [], opening: { moves: 3, weak: 0 } }
  const habits = { final: withBlunder ? scan : clean, tries: scan, takenBack: [] }
  return {
    id: `r${createdAt}`,
    status: 'done',
    createdAt,
    kind: 'full',
    games: [covered(game)],
    total: 1,
    scans: { g: habits },
    summaries: { plain: { text: 'You often leave pieces to be taken.', style: 'plain', ai: 'gemini:test-model' } },
  }
}

const today = new Date(2026, 11, 20, 9).getTime()

describe('downloaded analysis', () => {
  it('has a dated file name', () => {
    expect(markdownFilename(today)).toBe('habit-analysis-2026-12-20.md')
    expect(markdownFilename(today, true)).toBe('habit-analysis-history-2026-12-20.md')
  })

  it('has every section, written for a reader without the app', () => {
    const text = habitMarkdown(run(today), { style: 'plain', games: [game], previous: run(today - 1e9, false) })
    for (const heading of ['# Habit analysis, 2026-12-20', '## Summary', '## Your habits', '## What to practice', '## Progress since the previous analysis', '## Games covered']) {
      expect(text).toContain(heading)
    }
    expect(text).toContain('**Games covered:** 1')
    expect(text).toContain('gemini, model test-model')
    expect(text).toContain('You often leave pieces to be taken.')
    expect(text).toContain('### 1. Leaving pieces to be taken')
    expect(text).toMatch(/Examples:\n- Move 3, /)
    expect(text).toContain('Before pressing')
    expect(text).toContain('**New:** Leaving pieces to be taken')
    expect(text).not.toContain('⟦')
  })

  it('follows the notation setting', () => {
    const plain = habitMarkdown(run(today), { style: 'plain', games: [game] })
    const chess = habitMarkdown(run(today), { style: 'chess', games: [game] })
    expect(chess).toContain('Qxe5+')
    expect(plain).not.toContain('Qxe5+')
    expect(plain).toContain('in plain language')
    expect(chess).toContain('in chess notation')
  })

  it('says so when there is nothing to compare with, or no AI summary', () => {
    const bare = { ...run(today), summaries: {} }
    const text = habitMarkdown(bare, { style: 'plain', games: [] })
    expect(text).toContain('first saved analysis')
    expect(text).toContain('a game that has since been deleted')
    expect(text).not.toContain('AI summary written by')
  })

  it('puts every analysis in the history file, newest first', () => {
    const text = historyMarkdown([run(today - 1e9), run(today)], { style: 'plain', games: [game] })
    expect(text.indexOf('2026-12-20')).toBeLessThan(text.indexOf('# Habit analysis, 2026-12-0'))
    expect(text.match(/## Your habits/g)).toHaveLength(2)
  })
})

describe('progress', () => {
  it('shows a habit that is gone as better', () => {
    const changes = compareRuns(run(1), run(2, false))
    expect(changes.find((c) => c.title.includes('Leaving pieces'))?.trend).toBe('gone')
    expect(changes.find((c) => c.title === 'Mistakes in the opening')?.trend).toBe('better')
  })
})
