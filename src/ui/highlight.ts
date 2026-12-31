import { useSyncExternalStore } from 'react'

/** The move in the text that is being pointed at, or was tapped. */
export interface Mark {
  /** Which piece of text asked for it. */
  owner: string
  from: string
  to: string
  /** Position to show instead of the board's own. */
  fen?: string
  /** Show that position from Black's side. */
  flipped?: boolean
}

let hovered: Mark | null = null
let pinned: Mark | null = null
const listeners = new Set<() => void>()
const changed = () => {
  for (const listener of listeners) listener()
}
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export const useHighlight = () => useSyncExternalStore(subscribe, () => hovered ?? pinned)

/** Whether this piece of text is the one shown on the board. */
export const useIsMarked = (owner: string) =>
  useSyncExternalStore(subscribe, () => (hovered ?? pinned)?.owner === owner)

export function hover(mark: Mark) {
  hovered = mark
  changed()
}

export function unhover(owner: string) {
  if (hovered?.owner !== owner) return
  hovered = null
  changed()
}

/** A tap keeps the highlight until the same move is tapped again. */
export function togglePin(mark: Mark) {
  if (pinned?.owner === mark.owner) pinned = hovered = null
  else pinned = mark
  changed()
}

export function drop(owner: string) {
  if (pinned?.owner === owner) pinned = null
  if (hovered?.owner === owner) hovered = null
  changed()
}

export function clearHighlight() {
  if (!hovered && !pinned) return
  hovered = pinned = null
  changed()
}
