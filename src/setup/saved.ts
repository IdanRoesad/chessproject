/** A position kept from the analysis board, with the moves tried from it. Never counted as a played game. */
export interface SavedPosition {
  id: string
  name: string
  notes: string
  savedAt: number
  /** FEN the moves were played from. */
  start: string
  /** Moves made on the board from `start`, in UCI form. */
  moves: string[]
  /** How many of `moves` were on the board when saved; the rest can be stepped forward to. */
  shown: number
}

export const DEFAULT_NAME = 'Untitled position'

/** A name is never left empty, so every saved position can be found in the list. */
export const nameOrDefault = (name: string) => name.trim() || DEFAULT_NAME

export function newPosition(
  fields: Pick<SavedPosition, 'name' | 'notes' | 'start' | 'moves' | 'shown'>,
  id: string = crypto.randomUUID(),
  savedAt = Date.now(),
): SavedPosition {
  return { id, savedAt, ...fields, name: nameOrDefault(fields.name) }
}
