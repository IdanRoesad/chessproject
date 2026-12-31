import { NO_ANALYSIS, trimAnalysis, type Analysis } from '../analysis/stored'
import type { SavedGame } from '../game/record'
import { DRAFT_ID, type HabitRun } from '../habits/runs'
import { habitGame, type Review } from '../review/review'
import type { SavedPosition } from '../setup/saved'

// Analysis is stored apart from games so that saving one never overwrites the other.
const GAMES = 'games'
const ANALYSIS = 'analysis'
// Habit analyses, and the one unfinished run (id `draft`).
const RUNS = 'habitRuns'
// Positions saved from the analysis board. Kept apart from games, so nothing here is counted as played.
const POSITIONS = 'positions'
// Imported games and their reviews. Kept apart from games played here.
const REVIEWS = 'reviews'

let opening: Promise<IDBDatabase> | null = null

function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('chess', 4)
    // Versions 2 to 4 only add a store: saved games and their analysis are left as they are.
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(GAMES)) db.createObjectStore(GAMES, { keyPath: 'id' })
      if (!db.objectStoreNames.contains(ANALYSIS)) db.createObjectStore(ANALYSIS, { keyPath: 'gameId' })
      if (!db.objectStoreNames.contains(RUNS)) db.createObjectStore(RUNS, { keyPath: 'id' })
      if (!db.objectStoreNames.contains(POSITIONS)) db.createObjectStore(POSITIONS, { keyPath: 'id' })
      if (!db.objectStoreNames.contains(REVIEWS)) db.createObjectStore(REVIEWS, { keyPath: 'id' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  }).catch((error: unknown) => {
    opening = null
    throw error
  })
  return opening
}

/** Closes the connection, as when the app is closed. The next call opens it again. */
export async function closeDatabase(): Promise<void> {
  const db = await opening
  opening = null
  db?.close()
}

/** Runs requests in one transaction and resolves once it has committed. */
async function transact<T>(
  stores: string[],
  mode: IDBTransactionMode,
  run: (tx: IDBTransaction) => IDBRequest<T> | void,
): Promise<T | undefined> {
  const db = await open()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode)
    const request = run(tx)
    tx.oncomplete = () => resolve(request ? request.result : undefined)
    tx.onabort = () => reject(tx.error ?? new Error('Browser storage failed.'))
  })
}

/** Saves a game, setting aside any analysis of moves it no longer has. */
export async function saveGame(game: SavedGame): Promise<void> {
  await transact([GAMES, ANALYSIS], 'readwrite', (tx) => {
    const games = tx.objectStore(GAMES)
    const analysis = tx.objectStore(ANALYSIS)
    const previous = games.get(game.id)
    previous.onsuccess = () => {
      const old = previous.result as SavedGame | undefined
      games.put(game)
      if (!old) return
      const found = analysis.get(game.id)
      found.onsuccess = () => {
        if (!found.result) return
        const stored: Analysis = { ...NO_ANALYSIS, ...found.result }
        const trimmed = trimAnalysis(stored, old.moves, game.moves)
        if (trimmed !== stored) analysis.put({ gameId: game.id, ...trimmed })
      }
    }
  })
}

/** All saved games, newest first. */
export async function listGames(): Promise<SavedGame[]> {
  const games = await transact<SavedGame[]>([GAMES], 'readonly', (tx) => tx.objectStore(GAMES).getAll())
  return (games ?? []).sort((a, b) => b.createdAt - a.createdAt)
}

export async function deleteGame(id: string): Promise<void> {
  await transact([GAMES, ANALYSIS], 'readwrite', (tx) => {
    tx.objectStore(GAMES).delete(id)
    tx.objectStore(ANALYSIS).delete(id)
  })
}

export async function loadAnalysis(gameId: string): Promise<Analysis> {
  const found = await transact<Analysis | undefined>([ANALYSIS], 'readonly', (tx) =>
    tx.objectStore(ANALYSIS).get(gameId),
  )
  // Analysis saved before take-backs existed has no `tries`.
  return { positions: found?.positions ?? [], tries: found?.tries ?? {} }
}

export async function saveAnalysis(gameId: string, { positions, tries }: Analysis): Promise<void> {
  await transact([ANALYSIS], 'readwrite', (tx) => void tx.objectStore(ANALYSIS).put({ gameId, positions, tries }))
}

/** Saved habit analyses, newest first. An unfinished run is not one of them. */
export async function listRuns(): Promise<HabitRun[]> {
  const runs = await transact<HabitRun[]>([RUNS], 'readonly', (tx) => tx.objectStore(RUNS).getAll())
  return (runs ?? []).filter((run) => run.status === 'done').sort((a, b) => b.createdAt - a.createdAt)
}

/** Stores or replaces a finished analysis. */
export async function saveRun(run: HabitRun): Promise<void> {
  await transact([RUNS], 'readwrite', (tx) => void tx.objectStore(RUNS).put(run))
}

export async function deleteRun(id: string): Promise<void> {
  if (id === DRAFT_ID) return
  await transact([RUNS], 'readwrite', (tx) => void tx.objectStore(RUNS).delete(id))
}

export async function loadDraft(): Promise<HabitRun | null> {
  return (await transact<HabitRun | undefined>([RUNS], 'readonly', (tx) => tx.objectStore(RUNS).get(DRAFT_ID))) ?? null
}

export async function saveDraft(draft: HabitRun): Promise<void> {
  await transact([RUNS], 'readwrite', (tx) => void tx.objectStore(RUNS).put({ ...draft, id: DRAFT_ID, status: 'draft' }))
}

export async function discardDraft(): Promise<void> {
  await transact([RUNS], 'readwrite', (tx) => void tx.objectStore(RUNS).delete(DRAFT_ID))
}

/** Stores a finished analysis and drops the unfinished run in one step. */
export async function commitRun(run: HabitRun): Promise<void> {
  await transact([RUNS], 'readwrite', (tx) => {
    tx.objectStore(RUNS).put(run)
    tx.objectStore(RUNS).delete(DRAFT_ID)
  })
}

/** Saved analysis positions, most recently saved first. */
export async function listPositions(): Promise<SavedPosition[]> {
  const found = await transact<SavedPosition[]>([POSITIONS], 'readonly', (tx) => tx.objectStore(POSITIONS).getAll())
  return (found ?? []).sort((a, b) => b.savedAt - a.savedAt)
}

/** Stores a position, or replaces the one with the same id. */
export async function savePosition(position: SavedPosition): Promise<void> {
  await transact([POSITIONS], 'readwrite', (tx) => void tx.objectStore(POSITIONS).put(position))
}

export async function deletePosition(id: string): Promise<void> {
  await transact([POSITIONS], 'readwrite', (tx) => void tx.objectStore(POSITIONS).delete(id))
}

/** Imported reviews, newest first. */
export async function listReviews(): Promise<Review[]> {
  const found = await transact<Review[]>([REVIEWS], 'readonly', (tx) => tx.objectStore(REVIEWS).getAll())
  return (found ?? []).sort((a, b) => b.createdAt - a.createdAt)
}

/**
 * Stores a review. One counted in the habits also has its evaluations kept where
 * game analysis is kept, so that the habit analyzer does not search it again.
 */
export async function saveReview(review: Review): Promise<void> {
  await transact([REVIEWS, ANALYSIS], 'readwrite', (tx) => {
    tx.objectStore(REVIEWS).put(review)
    if (habitGame(review)) {
      const positions = review.done!.positions.map(({ score, best, pv }) => ({ score, best, pv }))
      tx.objectStore(ANALYSIS).put({ gameId: review.id, positions, tries: {} })
    } else tx.objectStore(ANALYSIS).delete(review.id)
  })
}

export async function deleteReview(id: string): Promise<void> {
  await transact([REVIEWS, ANALYSIS], 'readwrite', (tx) => {
    tx.objectStore(REVIEWS).delete(id)
    tx.objectStore(ANALYSIS).delete(id)
  })
}

/** The games the habit analyzer counts: those played here, and reviews marked to be included. */
export async function listHabitGames(): Promise<SavedGame[]> {
  const [games, reviews] = await Promise.all([listGames(), listReviews()])
  const included = reviews.flatMap((review) => habitGame(review) ?? [])
  return [...games, ...included].sort((a, b) => b.createdAt - a.createdAt)
}
