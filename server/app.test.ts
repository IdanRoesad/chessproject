import { createServer, request, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ExplainRequest } from '../src/ai/types.ts'
import { createHandler } from './app.ts'
import { createCache } from './cache.ts'
import { gemini } from './providers/gemini.ts'
import { configuredAi, type Ai } from './providers/index.ts'

const body: ExplainRequest = {
  style: 'plain',
  side: 'White',
  mine: true,
  moveNumber: 3,
  played: 'Qxe5+',
  quality: 'blunder',
  summary: 'Qxe5+ is a blunder. The engine preferred Bc4.',
  reasons: ['The queen on e5 is undefended: Black can play Nxe5.'],
  notes: [],
  objective: 'Develop the knight on b1.',
  bestLine: ['Bc4'],
  replyLine: ['Nxe5'],
}

let server: Server | undefined
afterEach(() => {
  server?.close()
  vi.unstubAllGlobals()
})

async function start(ai: Ai) {
  server = createServer(createHandler(ai, createCache()))
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve))
  const { port } = server.address() as AddressInfo
  // `fetch` does not allow overriding Host, so use the lower-level client.
  return (data: unknown = body, headers: Record<string, string> = {}, path = '/api/explain') =>
    new Promise<{ status: number; json: Record<string, string> }>((resolve, reject) => {
      const options = {
        port,
        host: '127.0.0.1',
        path,
        method: 'POST',
        headers: { 'content-type': 'application/json', ...headers },
      }
      const call = request(options, (response) => {
        let text = ''
        response.on('data', (chunk) => (text += chunk))
        response.on('end', () => resolve({ status: response.statusCode!, json: JSON.parse(text) }))
      })
      call.on('error', reject)
      call.end(JSON.stringify(data))
    })
}

describe('AI server', () => {
  it('sends only the report, and answers a repeat from the cache', async () => {
    const generate = vi.fn(async (_prompt: { text: string }) => 'Your queen can be taken.')
    const post = await start({ id: 'fake:1', generate })
    expect(await post()).toEqual({ status: 200, json: { text: 'Your queen can be taken.', ai: 'fake:1' } })
    await post()
    expect(generate).toHaveBeenCalledTimes(1)
    expect(generate.mock.calls[0][0].text).toContain('The queen on e5 is undefended')
  })

  it('does not cache failures', async () => {
    const generate = vi.fn(async () => 'ok').mockRejectedValueOnce(new Error('offline'))
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const post = await start({ id: 'fake:1', generate })
    expect((await post()).status).toBe(502)
    expect((await post()).status).toBe(200)
    log.mockRestore()
  })

  it('refuses other sites and incomplete requests', async () => {
    const generate = vi.fn(async () => 'ok')
    const post = await start({ id: 'fake:1', generate })
    expect((await post(body, { origin: 'https://example.com' })).status).toBe(403)
    expect((await post(body, { host: 'example.com' })).status).toBe(403)
    expect((await post(body, { 'content-type': 'text/plain' })).status).toBe(415)
    expect((await post({ ...body, reasons: 'no' })).status).toBe(400)
    expect(generate).not.toHaveBeenCalled()
  })

  it('summarizes a habit report, and refuses a malformed one', async () => {
    const generate = vi.fn(async (_prompt: { text: string }) => 'You leave pieces loose.')
    const post = await start({ id: 'fake:1', generate })
    const habits = {
      style: 'plain',
      scope: 'all',
      games: 2,
      openingMoves: 20,
      openingWeakMoves: 3,
      laterMoves: 10,
      laterWeakMoves: 1,
      unexplained: 1,
      patterns: [{ title: 'Leaving pieces to be taken', tentative: false, count: 2, games: 2, examples: ['x'] }],
    }
    expect((await post(habits, {}, '/api/habits')).json).toEqual({ text: 'You leave pieces loose.', ai: 'fake:1' })
    expect(generate.mock.calls[0][0].text).toContain('Leaving pieces to be taken')
    expect((await post({ ...habits, patterns: [null] }, {}, '/api/habits')).status).toBe(400)
    expect((await post(habits, {}, '/api/other')).status).toBe(404)
    expect(generate).toHaveBeenCalledTimes(1)
  })

  it('explains a comparison from both lines and the detected differences only', async () => {
    const generate = vi.fn(async (_prompt: { text: string }) => 'The center differs.')
    const post = await start({ id: 'fake:1', generate })
    const compare = {
      style: 'plain',
      side: 'White',
      mine: true,
      moveNumber: 2,
      played: 'Nf3',
      best: 'd4',
      playedLine: ['Nf3', 'Bb7'],
      bestLine: ['d4', 'Bb7'],
      verdict: 'Minor preference.',
      reason: 'No clear reason found.',
      downside: null,
      differences: ['Center: something.'],
    }
    expect((await post(compare, {}, '/api/compare')).json).toEqual({ text: 'The center differs.', ai: 'fake:1' })
    await post(compare, {}, '/api/compare')
    expect(generate).toHaveBeenCalledTimes(1)
    expect(generate.mock.calls[0][0].text).toContain('Center: something.')
    // With nothing detected the AI may still be asked about the two lines.
    expect((await post({ ...compare, differences: [] }, {}, '/api/compare')).status).toBe(200)
    expect((await post({ ...compare, reason: undefined }, {}, '/api/compare')).status).toBe(400)
  })

  it('tells the AI how to write moves, and refuses an unknown way', async () => {
    const generate = vi.fn(async (_prompt: { system: string }) => 'ok')
    const post = await start({ id: 'fake:1', generate })
    await post()
    await post({ ...body, style: 'chess' })
    expect(generate.mock.calls[0][0].system).toContain('Never use chess notation')
    expect(generate.mock.calls[1][0].system).toContain('Write moves in standard chess notation')
    expect((await post({ ...body, style: 'other' })).status).toBe(400)
  })

  it('says which key is missing', async () => {
    const post = await start(configuredAi({}))
    expect(await post()).toEqual({
      status: 503,
      json: { error: 'No API key. Add GEMINI_API_KEY to .env and restart the app.' },
    })
  })
})

describe('gemini', () => {
  const reply = (status: number, data: unknown) => {
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify(data), { status }))
    vi.stubGlobal('fetch', fetch)
    return fetch
  }
  const ask = () => gemini.generate({ system: 's', text: 't' }, gemini.defaultModel, 'test-key')

  it('keeps the key out of the address and reads the answer', async () => {
    const fetch = reply(200, { candidates: [{ content: { parts: [{ text: ' Hello. ' }] } }] })
    expect(await ask()).toBe('Hello.')
    const [url, init] = fetch.mock.calls[0]
    expect(url).not.toContain('test-key')
    expect(init.headers).toMatchObject({ 'x-goog-api-key': 'test-key' })
  })

  it('reports rate limits and cut-off answers', async () => {
    reply(429, {})
    await expect(ask()).rejects.toThrow('rate limit')
    reply(200, { candidates: [{ content: { parts: [{ text: 'Half' }] }, finishReason: 'MAX_TOKENS' }] })
    await expect(ask()).rejects.toThrow('no complete answer')
  })
})
