import { useEffect, useMemo, useRef, useState } from 'react'
import { askHabits, summarySource } from '../ai/client'
import { analyzeGame } from '../analysis/analyzeGame'
import { missingTries } from '../analysis/stored'
import { createStockfish, type UciEngine } from '../engine/uciEngine'
import type { SavedGame } from '../game/record'
import { habitReport, isAnalyzed, scanGame, scanTries, takenBack } from '../habits/habits'
import { habitRequest } from '../habits/request'
import { runAnalysis, type RunDeps, type RunOutcome } from '../habits/runner'
import { coverage, type GameHabits, type HabitRun, type SavedSummary } from '../habits/runs'
import {
  commitRun,
  deleteRun,
  discardDraft,
  listHabitGames,
  listRuns,
  loadAnalysis,
  loadDraft,
  saveDraft,
  saveRun,
} from '../storage/db'
import { currentStyle } from './useStyle'

export type { GameHabits }

// Collecting facts takes a while, so a game is only scanned again once it has changed.
const scanned = new Map<string, GameHabits>()

async function countHabits(game: SavedGame): Promise<GameHabits | null> {
  const analysis = await loadAnalysis(game.id)
  if (!isAnalyzed(game, analysis)) return null
  const key = JSON.stringify([game.id, game.moves, game.takebacks])
  let found = scanned.get(key)
  if (!found) {
    found = {
      final: scanGame(game, analysis.positions),
      tries: scanTries(game, analysis),
      takenBack: takenBack(game, analysis),
    }
    scanned.set(key, found)
  }
  return found
}

/** The AI summary of a run's final moves, in the way moves are written now. */
async function summarize(run: HabitRun): Promise<SavedSummary | null> {
  const style = currentStyle()
  const scans = run.games.flatMap((g) => (run.scans[g.id] ? [run.scans[g.id].final] : []))
  const request = habitRequest(habitReport(scans), 'all', false, { style, preview: true })
  if (!request) return null
  const text = await askHabits(request)
  return { text, style, ai: summarySource(request) ?? null }
}

/** Lets the screen repaint between games. */
const breathe = () => new Promise((resolve) => setTimeout(resolve))

/**
 * Saved habit analyses. Nothing is analyzed until asked: opening the screen
 * only reads what is stored.
 */
export function useHabits() {
  const [games, setGames] = useState<SavedGame[] | null>(null)
  const [runs, setRuns] = useState<HabitRun[]>([])
  const [draft, setDraft] = useState<HabitRun | null>(null)
  const [viewing, setViewing] = useState<string | null>(null)
  const [running, setRunning] = useState(false)
  const [progress, setProgress] = useState('')
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const job = useRef<AbortController | null>(null)

  const latest = runs[0] ?? null
  const shown = runs.find((r) => r.id === viewing) ?? latest
  const previous = shown ? (runs[runs.indexOf(shown) + 1] ?? null) : null
  const news = useMemo(() => (games ? coverage(latest, games) : null), [games, latest])

  async function reload() {
    const [saved, history, unfinished] = await Promise.all([listHabitGames(), listRuns(), loadDraft()])
    setGames(saved)
    setRuns(history)
    setDraft(unfinished)
    return { saved, history, unfinished }
  }

  const report = (reason: unknown) => setError(reason instanceof Error ? reason.message : String(reason))

  async function start(mode: 'update' | 'full') {
    job.current?.abort()
    const abort = new AbortController()
    job.current = abort
    setRunning(true)
    setError(null)
    setNotice(null)
    setProgress('')
    let engine: UciEngine | null = null
    const dispose = () => {
      engine?.dispose()
      engine = null
    }
    // The engine is stopped as soon as the job is, not when its search ends.
    abort.signal.addEventListener('abort', dispose)
    try {
      const { saved, history, unfinished } = await reload()
      if (mode === 'full') scanned.clear()
      let label = ''
      const deps: RunDeps = {
        async analyze(game, signal) {
          await breathe()
          await analyzeGame(game, () => (engine ??= createStockfish()), signal, (done) => {
            const left = game.moves.length + 1 - done.positions.length + missingTries(game, done).length
            setProgress(`${label}, ${left} positions left`)
          })
          if (signal.aborted) return null
          const habits = await countHabits(game)
          if (!habits) throw new Error('A game could not be analyzed completely.')
          return habits
        },
        saveDraft,
        commit: commitRun,
        summarize,
      }
      const outcome: RunOutcome = await runAnalysis(
        {
          games: saved,
          previous: history[0] ?? null,
          draft: unfinished,
          mode,
          signal: abort.signal,
          onProgress: (done, total) => {
            label = `game ${Math.min(done + 1, total)} of ${total}`
            setProgress(label)
          },
        },
        deps,
      )
      await reload()
      if (outcome.status === 'done') {
        setViewing(outcome.run.id)
        if (outcome.summaryError) setNotice(`Saved without an AI summary: ${outcome.summaryError}`)
      } else if (outcome.status === 'failed') {
        setError(`${outcome.error} Finished games were kept, and the previous result is unchanged.`)
      }
    } catch (reason) {
      report(reason)
    } finally {
      dispose()
      if (job.current === abort) {
        job.current = null
        setRunning(false)
      }
    }
  }

  const stop = () => job.current?.abort()

  const remove = async (id: string) => {
    await deleteRun(id)
    if (viewing === id) setViewing(null)
    await reload()
  }

  const dropDraft = async () => {
    await discardDraft()
    await reload()
  }

  /** Remembers an AI summary asked for on the screen, with the analysis it describes. */
  const keepSummary = async (run: HabitRun, summary: SavedSummary) => {
    const next = { ...run, summaries: { ...run.summaries, [summary.style]: summary } }
    await saveRun(next)
    setRuns((all) => all.map((r) => (r.id === run.id ? next : r)))
  }

  useEffect(() => {
    reload().catch(report)
    return () => job.current?.abort()
  }, [])

  return {
    games,
    runs,
    shown,
    previous,
    news,
    draft,
    running,
    progress,
    notice,
    error,
    select: setViewing,
    update: () => start('update'),
    reanalyze: () => start('full'),
    stop,
    remove,
    dropDraft,
    keepSummary,
  }
}
