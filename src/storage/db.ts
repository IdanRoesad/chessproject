import type { PositionEval } from '../analysis/grade'
import type { SavedGame } from '../game/record'

// Analysis is stored apart from games so that saving one never overwrites the other.
const GAMES = 'games'
const ANALYSIS = 'analysis'

let opening: Promise<IDBDatabase> | null = null

function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('chess', 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore(GAMES, { keyPath: 'id' })
      request.result.createObjectStore(ANALYSIS, { keyPath: 'gameId' })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  }).catch((error: unknown) => {
    opening = null
    throw error
  })
  return opening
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

export async function saveGame(game: SavedGame): Promise<void> {
  await transact([GAMES], 'readwrite', (tx) => void tx.objectStore(GAMES).put(game))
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

export async function loadAnalysis(gameId: string): Promise<PositionEval[]> {
  const found = await transact<{ positions: PositionEval[] } | undefined>([ANALYSIS], 'readonly', (tx) =>
    tx.objectStore(ANALYSIS).get(gameId),
  )
  return found?.positions ?? []
}

export async function saveAnalysis(gameId: string, positions: PositionEval[]): Promise<void> {
  await transact([ANALYSIS], 'readwrite', (tx) => void tx.objectStore(ANALYSIS).put({ gameId, positions }))
}
