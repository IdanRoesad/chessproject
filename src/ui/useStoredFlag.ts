import { useSyncExternalStore } from 'react'

const listeners = new Set<() => void>()
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** An on/off setting remembered in the browser and shared by every screen. */
export function useStoredFlag(name: string): [boolean, (value: boolean) => void] {
  const value = useSyncExternalStore(subscribe, () => localStorage.getItem(name) === 'on')
  const set = (next: boolean) => {
    localStorage.setItem(name, next ? 'on' : 'off')
    for (const listener of listeners) listener()
  }
  return [value, set]
}
