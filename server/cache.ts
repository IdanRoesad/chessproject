import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

export interface Cache {
  get(key: string): string | undefined
  set(key: string, value: string): void
}

/** Keeps answers in a JSON file. Without a file, they last as long as the process. */
export function createCache(file?: string): Cache {
  let entries = new Map<string, string>()
  if (file) {
    try {
      entries = new Map(Object.entries(JSON.parse(readFileSync(file, 'utf8')) as Record<string, string>))
    } catch {
      // No cache yet, or an unreadable one: start empty.
    }
  }
  return {
    get: (key) => entries.get(key),
    set(key, value) {
      entries.set(key, value)
      if (!file) return
      try {
        mkdirSync(dirname(file), { recursive: true })
        writeFileSync(file, JSON.stringify(Object.fromEntries(entries)))
      } catch (error) {
        console.warn('Could not write the AI cache:', error)
      }
    },
  }
}
