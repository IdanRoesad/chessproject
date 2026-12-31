import { afterEach, describe, expect, it, vi } from 'vitest'
import { askAi, cachedAnswer } from './client'
import type { ExplainRequest } from './types'

const request: ExplainRequest = {
  style: 'plain',
  side: 'White',
  mine: true,
  moveNumber: 1,
  played: 'e4',
  quality: 'best',
  summary: 'e4 is best.',
  reasons: [],
  notes: [],
  objective: null,
  bestLine: [],
  replyLine: [],
}

describe('AI answers', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('asks once for a move that is explained again, as after undo and redo', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ text: 'Good.' })))
    vi.stubGlobal('fetch', fetch)

    await Promise.all([askAi(request), askAi({ ...request })])
    expect(cachedAnswer({ ...request })).toBe('Good.')
    expect(await askAi({ ...request })).toBe('Good.')
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})
