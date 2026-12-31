import type { CompareRequest, ExplainRequest, ExplainResponse, HabitRequest } from './types'

// Answers already received, so revisiting a move does not ask again.
const answers = new Map<string, string>()
const pending = new Map<string, Promise<string>>()
// Which provider and model gave each answer.
const sources = new Map<string, string>()

const key = (path: string, body: string) => `${path} ${body}`

export const cachedAnswer = (request: ExplainRequest) =>
  answers.get(key('/api/explain', JSON.stringify(request)))

export const cachedComparison = (request: CompareRequest) =>
  answers.get(key('/api/compare', JSON.stringify(request)))

export const cachedSummary = (request: HabitRequest) => answers.get(key('/api/habits', JSON.stringify(request)))

/** `provider:model` that wrote a summary received in this session, if known. */
export const summarySource = (request: HabitRequest) => sources.get(key('/api/habits', JSON.stringify(request)))

async function send(path: string, body: string): Promise<{ text: string; ai?: string }> {
  const unreachable = new Error('The AI server is not running. Start the app with npm run dev.')
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body,
  }).catch(() => {
    throw unreachable
  })
  const reply = (await response.json().catch(() => null)) as ExplainResponse | null
  if (reply && 'text' in reply) return reply
  throw reply ? new Error(reply.error) : unreachable
}

export const askAi = (request: ExplainRequest) => ask('/api/explain', JSON.stringify(request))

export const askComparison = (request: CompareRequest) => ask('/api/compare', JSON.stringify(request))

export const askHabits = (request: HabitRequest) => ask('/api/habits', JSON.stringify(request))

function ask(path: string, body: string): Promise<string> {
  const id = key(path, body)
  const known = answers.get(id)
  if (known) return Promise.resolve(known)
  let waiting = pending.get(id)
  if (!waiting) {
    waiting = send(path, body)
      .then(({ text, ai }) => {
        answers.set(id, text)
        if (ai) sources.set(id, ai)
        return text
      })
      .finally(() => pending.delete(id))
    pending.set(id, waiting)
  }
  return waiting
}
