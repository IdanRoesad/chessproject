import { AiError, type Provider } from './types.ts'

const BASE = 'https://generativelanguage.googleapis.com/v1beta/models'
const TIMEOUT_MS = 20_000

interface Reply {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[]
  error?: { message?: string }
}

export const gemini: Provider = {
  keyVariable: 'GEMINI_API_KEY',
  defaultModel: 'gemini-3.5-flash-lite',

  async generate({ system, text }, model, apiKey) {
    const response = await fetch(`${BASE}/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text }] }],
        generationConfig: {
          // Thinking counts against this limit, so it leaves room beyond the short answer.
          maxOutputTokens: 2048,
          // Rewording needs little thought. Not every model accepts this level.
          ...(model.includes('flash-lite') && { thinkingConfig: { thinkingLevel: 'MINIMAL' } }),
        },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })

    const reply = (await response.json().catch(() => ({}))) as Reply
    if (response.status === 429) throw new AiError('Gemini rate limit reached. Try again shortly.', 429)
    if (!response.ok) {
      throw new AiError(`Gemini: ${reply.error?.message ?? `request failed (${response.status})`}`)
    }

    const candidate = reply.candidates?.[0]
    const answer = (candidate?.content?.parts ?? [])
      .filter((part) => !part.thought)
      .map((part) => part.text ?? '')
      .join('')
      .trim()
    if (!answer || candidate?.finishReason === 'MAX_TOKENS') {
      throw new AiError('Gemini returned no complete answer.')
    }
    return answer
  },
}
