import { createHash } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { CompareRequest, ExplainRequest, ExplainResponse, HabitRequest } from '../src/ai/types.ts'
import type { Cache } from './cache.ts'
import { buildComparePrompt, buildHabitPrompt, buildPrompt } from './prompt.ts'
import type { Ai } from './providers/index.ts'
import { AiError, type Prompt } from './providers/types.ts'

const MAX_BODY = 32_000
const QUALITIES = ['best', 'good', 'inaccuracy', 'mistake', 'blunder']
const LOCAL_HOSTS = ['127.0.0.1', 'localhost']

const isText = (value: unknown): value is string => typeof value === 'string'
const isStyle = (value: unknown) => value === 'plain' || value === 'chess'
const isList = (value: unknown) => Array.isArray(value) && value.every(isText)

function isExplainRequest(value: unknown): value is ExplainRequest {
  if (typeof value !== 'object' || value === null) return false
  const r = value as Record<string, unknown>
  return (
    isStyle(r.style) &&
    (r.side === 'White' || r.side === 'Black') &&
    typeof r.mine === 'boolean' &&
    Number.isInteger(r.moveNumber) &&
    isText(r.played) &&
    isText(r.quality) &&
    QUALITIES.includes(r.quality) &&
    isText(r.summary) &&
    isList(r.reasons) &&
    isList(r.notes) &&
    (r.objective === null || isText(r.objective)) &&
    isList(r.bestLine) &&
    isList(r.replyLine)
  )
}

function isCompareRequest(value: unknown): value is CompareRequest {
  if (typeof value !== 'object' || value === null) return false
  const r = value as Record<string, unknown>
  return (
    isStyle(r.style) &&
    (r.side === 'White' || r.side === 'Black') &&
    typeof r.mine === 'boolean' &&
    Number.isInteger(r.moveNumber) &&
    isText(r.played) &&
    isText(r.best) &&
    isText(r.verdict) &&
    isText(r.reason) &&
    (r.downside === null || isText(r.downside)) &&
    isList(r.playedLine) &&
    isList(r.bestLine) &&
    isList(r.differences)
  )
}

function isHabitRequest(value: unknown): value is HabitRequest {
  if (typeof value !== 'object' || value === null) return false
  const r = value as Record<string, unknown>
  const counts = ['games', 'openingMoves', 'openingWeakMoves', 'laterMoves', 'laterWeakMoves', 'unexplained']
  const isPattern = (p: Record<string, unknown> | null) =>
    typeof p === 'object' &&
    p !== null &&
    isText(p.title) &&
    typeof p.tentative === 'boolean' &&
    Number.isInteger(p.count) &&
    Number.isInteger(p.games) &&
    isList(p.examples)
  return (
    isStyle(r.style) &&
    (r.scope === 'game' || r.scope === 'all') &&
    (r.firstTries === undefined || typeof r.firstTries === 'boolean') &&
    counts.every((name) => Number.isInteger(r[name])) &&
    Array.isArray(r.patterns) &&
    r.patterns.length > 0 &&
    r.patterns.every(isPattern)
  )
}

/** Each address turns a valid request into a prompt, and anything else into null. */
const ROUTES: Record<string, (body: unknown) => Prompt | null> = {
  '/api/explain': (body) => (isExplainRequest(body) ? buildPrompt(body) : null),
  '/api/compare': (body) => (isCompareRequest(body) ? buildComparePrompt(body) : null),
  '/api/habits': (body) => (isHabitRequest(body) ? buildHabitPrompt(body) : null),
}

/**
 * Turns away requests made by other websites open in the same browser, which
 * could otherwise spend the API key.
 */
function isLocal(request: IncomingMessage): boolean {
  const { host, origin } = request.headers
  try {
    if (!LOCAL_HOSTS.includes(new URL(`http://${host}`).hostname)) return false
    return !origin || LOCAL_HOSTS.includes(new URL(origin).hostname)
  } catch {
    return false
  }
}

async function readJson(request: IncomingMessage): Promise<unknown> {
  request.setEncoding('utf8')
  let body = ''
  for await (const chunk of request) {
    body += chunk
    if (body.length > MAX_BODY) throw new AiError('The request is too large.', 413)
  }
  try {
    return JSON.parse(body)
  } catch {
    throw new AiError('The request is not valid JSON.', 400)
  }
}

export function createHandler(ai: Ai, cache: Cache) {
  async function answerTo(request: IncomingMessage): Promise<string> {
    if (!isLocal(request)) throw new AiError('Only the local app may use this server.', 403)
    const path = request.url ?? ''
    if (request.method !== 'POST' || !Object.hasOwn(ROUTES, path)) throw new AiError('Not found.', 404)
    // Requiring JSON stops other sites from sending this without permission from this server.
    if (!request.headers['content-type']?.startsWith('application/json')) {
      throw new AiError('Send JSON.', 415)
    }
    const prompt = ROUTES[path](await readJson(request))
    if (!prompt) throw new AiError('The request is incomplete.', 400)

    const key = createHash('sha256').update(JSON.stringify([ai.id, prompt])).digest('hex')
    const cached = cache.get(key)
    if (cached) return cached
    const answer = await ai.generate(prompt)
    cache.set(key, answer)
    return answer
  }

  return async (request: IncomingMessage, response: ServerResponse) => {
    const send = (status: number, body: ExplainResponse) => {
      response.writeHead(status, { 'content-type': 'application/json' })
      response.end(JSON.stringify(body))
    }
    try {
      send(200, { text: await answerTo(request), ai: ai.id })
    } catch (error) {
      if (error instanceof AiError) return send(error.status, { error: error.message })
      console.error(error)
      send(502, { error: 'The AI provider could not be reached.' })
    }
  }
}
