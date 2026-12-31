import { Chess } from 'chess.js'
import { useMemo } from 'react'
import type { SavedGame } from '../game/record'
import { dateText, habitMarkdown, historyMarkdown, markdownFilename } from '../habits/markdown'
import { compareRuns, runReports, type Change, type HabitRun } from '../habits/runs'
import { Board } from './Board'
import { downloadText } from './download'
import { HabitViews } from './HabitReportView'
import { useHabits } from './useHabits'
import { useStyle } from './useStyle'

const START = new Chess().fen()

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
const label = (run: HabitRun) => `${dateText(run.createdAt)} · ${plural(run.games.length, 'game')}`

const TREND = { better: 'Better', worse: 'Worse', same: 'About the same', new: 'New', gone: 'Gone' }

function changeText({ before, now, unit, trend }: Change) {
  const show = (x: number) => (unit === 'of moves' ? `${Math.round(x * 100)}%` : x.toFixed(1))
  if (trend === 'new') return `now ${show(now)} ${unit}`
  if (trend === 'gone') return `was ${show(before)} ${unit}`
  return `${show(before)} → ${show(now)} ${unit}`
}

/** Saved habit analyses: the latest, how it compares with the one before, and the history. */
export function HabitsScreen({ onShow }: { onShow: (game: SavedGame, ply: number) => void }) {
  const h = useHabits()
  const [style] = useStyle()
  const { games, runs, shown, previous, news, draft, running } = h
  const reports = useMemo(() => (shown ? runReports(shown) : null), [shown])
  const changes = useMemo(() => (shown && previous ? compareRuns(previous, shown) : []), [shown, previous])

  const fresh = news?.fresh.length ?? 0
  const changed = news?.changed.length ?? 0
  const removed = news?.removed.length ?? 0
  const isLatest = shown === runs[0]
  const everything = games?.length ?? 0

  const download = (all: boolean) => {
    if (!shown || !games) return
    const text = all
      ? historyMarkdown(runs, { style, games })
      : habitMarkdown(shown, { style, games, previous })
    downloadText(markdownFilename(all ? Date.now() : shown.createdAt, all), text)
  }

  return (
    <main className="habits">
      {reports && reports.scans.length > 0 && (
        <div className="board small">
          <Board options={{ id: 'habits', position: START, allowDragging: false, allowDrawingArrows: false }} />
          <p className="hint">Point at or tap a move in the list to see it here.</p>
        </div>
      )}
      <section className="card games">
        <h2>Your habits</h2>
        <p className="hint">
          Counted from your own moves in saved games, and in reviewed games you ticked “Include in habits”. The computer (Stockfish) judges the moves and the app detects the reasons.
        </p>
        {h.error && <p className="status error">{h.error}</p>}
        {h.notice && <p className="status">{h.notice}</p>}
        {!games && !h.error && <p className="line">Loading…</p>}
        {games?.length === 0 && <p className="line">No saved games yet.</p>}

        {games && games.length > 0 && !shown && !running && (
          <>
            <p className="line">
              No analysis saved yet. Analyzing {plural(everything, 'game')} can take a while, and each finished game is kept.
            </p>
            <div className="row">
              <button className="primary" onClick={h.update}>
                Analyze {plural(everything, 'game')}
              </button>
            </div>
          </>
        )}

        {running && (
          <div className="row">
            <p className="status" role="status">
              Analyzing… {h.progress}
            </p>
            <button onClick={h.stop}>Stop and keep progress</button>
          </div>
        )}

        {draft && !running && (
          <div className="row">
            <p className="status" role="status">
              An unfinished analysis is saved: {draft.games.length} of {draft.total} games done.
              {shown && ' The saved result below is unchanged.'}
            </p>
            <button onClick={draft.kind === 'full' ? h.reanalyze : h.update}>Continue</button>
            <button onClick={h.dropDraft}>Discard</button>
          </div>
        )}

        {shown && (
          <>
            <h3>Analysis of {dateText(shown.createdAt)}</h3>
            <p className="hint">
              Covers {plural(shown.games.length, 'game')}
              {shown.kind === 'update' && ' (updated from an earlier analysis)'}.
              {shown.summaries[style]?.ai && ` AI summary: ${shown.summaries[style]?.ai?.replace(':', ', model ')}.`}
              {!isLatest && ' This is an older analysis.'}
            </p>

            {isLatest && !running && (fresh > 0 || changed > 0 || removed > 0) && (
              <div className="row">
                <p className="status" role="status">
                  {[
                    fresh > 0 && `${plural(fresh, 'new game')} since this analysis`,
                    changed > 0 && `${plural(changed, 'game')} changed`,
                    removed > 0 && `${plural(removed, 'game')} deleted`,
                  ]
                    .filter(Boolean)
                    .join(', ')}
                  .
                </p>
                <button className="primary" onClick={h.update}>
                  Update
                </button>
              </div>
            )}

            <div className="row">
              <button onClick={() => download(false)}>Download .md</button>
              {runs.length > 1 && <button onClick={() => download(true)}>Download all as .md</button>}
              <button
                disabled={running || everything === 0}
                title="Counts every game again from the saved computer analysis"
                onClick={() => {
                  if (confirm('Count every game again? The new result is added to the history, and earlier analyses are kept.')) {
                    h.reanalyze()
                  }
                }}
              >
                Re-analyze everything
              </button>
            </div>

            {reports && reports.scans.length > 0 && (
              <HabitViews
                final={reports.final}
                tries={reports.tries}
                takenBack={reports.takenBack}
                scope="all"
                saved={shown.summaries[style]}
                onSummary={(summary) => h.keepSummary(shown, summary)}
                onShow={(ply, gameId) => {
                  const game = games?.find((g) => g.id === gameId)
                  if (game) onShow(game, ply)
                }}
              />
            )}

            {previous && (
              <details open>
                <summary>Progress since {dateText(previous.createdAt)}</summary>
                <ul className="patterns">
                  {changes.map((c) => (
                    <li key={c.title}>
                      <strong>{c.title}</strong>
                      <span className="hint">
                        {TREND[c.trend]}: {changeText(c)}
                      </span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </>
        )}

        {runs.length > 0 && (
          <details>
            <summary>History ({runs.length})</summary>
            <ul className="patterns">
              {runs.map((run) => (
                <li key={run.id}>
                  <strong>{label(run)}</strong>
                  <div className="row">
                    <button aria-pressed={run === shown} onClick={() => h.select(run.id)}>
                      View
                    </button>
                    <button
                      disabled={running}
                      onClick={() => {
                        if (confirm(`Delete the analysis of ${label(run)}? Your games are not affected.`)) h.remove(run.id)
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>
    </main>
  )
}
