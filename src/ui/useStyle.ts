import type { Color } from 'chess.js'
import { useMemo, useSyncExternalStore } from 'react'
import type { Style, Voice } from '../explain/notation'

const KEY = 'notation'
const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** The setting as it is now, for code outside a component. */
export const currentStyle = (): Style => (localStorage.getItem(KEY) === 'chess' ? 'chess' : 'plain')

/** The "how are moves written" setting, remembered in the browser. Plain unless chosen otherwise. */
export function useStyle(): [Style, (style: Style) => void] {
  const style = useSyncExternalStore(subscribe, () => (localStorage.getItem(KEY) === 'chess' ? 'chess' : 'plain'))
  const set = (next: Style) => {
    localStorage.setItem(KEY, next)
    for (const listener of listeners) listener()
  }
  return [style, set]
}

/** The setting together with which color, if any, is the user's. */
export function useVoice(viewer?: Color, preview = false): Voice {
  const [style] = useStyle()
  return useMemo(() => ({ style, viewer, preview }), [style, viewer, preview])
}
