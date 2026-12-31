import { useEffect, useRef, useState } from 'react'
import { createStockfish, type UciEngine } from '../engine/uciEngine'
import { analyzeReview } from '../review/analyze'
import type { Review, ReviewRun } from '../review/review'
import { deleteReview, listReviews, saveReview } from '../storage/db'

/** The saved reviews, and the one analysis that may be running. */
export function useReviews() {
  const [reviews, setReviews] = useState<Review[] | null>(null)
  const [running, setRunning] = useState<{ id: string; run: ReviewRun | null } | null>(null)
  const [error, setError] = useState<string | null>(null)
  // The newest copy of each review, so that progress never undoes a choice made meanwhile.
  const current = useRef(new Map<string, Review>())
  const job = useRef<{ id: string; abort: AbortController; engine: UciEngine } | null>(null)

  const report = (reason: unknown) => setError(reason instanceof Error ? reason.message : String(reason))
  const publish = () => setReviews([...current.current.values()].sort((a, b) => b.createdAt - a.createdAt))

  async function update(id: string, patch: Partial<Review>) {
    const review = current.current.get(id)
    if (!review) return
    const next = { ...review, ...patch }
    current.current.set(id, next)
    publish()
    await saveReview(next).catch(report)
  }

  async function add(review: Review) {
    current.current.set(review.id, review)
    publish()
    await saveReview(review).catch(report)
  }

  /** Stops the running analysis. What it had finished is kept to carry on from. */
  function cancel() {
    job.current?.abort.abort()
    job.current?.engine.dispose()
    job.current = null
    setRunning(null)
  }

  async function analyze(id: string, depth: number) {
    cancel()
    const review = current.current.get(id)
    if (!review) return
    setError(null)
    const abort = new AbortController()
    let engine: UciEngine
    try {
      engine = createStockfish()
    } catch (reason) {
      return report(reason)
    }
    job.current = { id, abort, engine }
    setRunning({ id, run: null })
    try {
      const run = await analyzeReview(review, depth, review.partial, engine, abort.signal, async (partial) => {
        if (abort.signal.aborted) return
        setRunning({ id, run: partial })
        await update(id, { partial })
      })
      if (run) await update(id, { done: run, partial: null })
    } catch (reason) {
      if (!abort.signal.aborted) report(reason)
    } finally {
      if (job.current?.abort === abort) {
        engine.dispose()
        job.current = null
        setRunning(null)
      }
    }
  }

  async function remove(id: string) {
    if (job.current?.id === id) cancel()
    current.current.delete(id)
    publish()
    await deleteReview(id).catch(report)
  }

  useEffect(() => {
    listReviews()
      .then((found) => {
        for (const review of found) if (!current.current.has(review.id)) current.current.set(review.id, review)
        publish()
      })
      .catch(report)
    return cancel
  }, [])

  return { reviews, running, error, add, update, analyze, cancel, remove }
}
