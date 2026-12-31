import { useEffect } from 'react'

// These use the arrow keys themselves.
const OWN_KEYS = 'textarea, select, input:not([type=checkbox])'

/** Runs an action for a key pressed anywhere on the page, while `active`. */
export function useKeys(actions: Record<string, () => void>, active = true) {
  useEffect(() => {
    if (!active) return
    const onKey = (event: KeyboardEvent) => {
      // Alt with an arrow is the browser's own back and forward.
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      if (event.target instanceof Element && event.target.matches(OWN_KEYS)) return
      const action = actions[event.key]
      if (!action) return
      event.preventDefault()
      action()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
}
