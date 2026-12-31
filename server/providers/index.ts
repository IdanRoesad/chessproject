import { gemini } from './gemini.ts'
import { AiError, type Prompt, type Provider } from './types.ts'

const PROVIDERS: Record<string, Provider> = { gemini }

export interface Ai {
  /** Identifies the provider and model, so cached answers are not shared between them. */
  id: string
  generate(prompt: Prompt): Promise<string>
}

/** Reads the provider, model and key from the environment. */
export function configuredAi(env: Record<string, string | undefined>): Ai {
  const name = env.AI_PROVIDER?.trim().toLowerCase() || 'gemini'
  const provider = Object.hasOwn(PROVIDERS, name) ? PROVIDERS[name] : undefined
  const model = env.AI_MODEL?.trim() || provider?.defaultModel || ''
  return {
    id: `${name}:${model}`,
    async generate(prompt) {
      if (!provider) {
        throw new AiError(`Unknown AI_PROVIDER "${name}". Available: ${Object.keys(PROVIDERS).join(', ')}.`, 503)
      }
      const key = env[provider.keyVariable]?.trim()
      if (!key) {
        throw new AiError(`No API key. Add ${provider.keyVariable} to .env and restart the app.`, 503)
      }
      return provider.generate(prompt, model, key)
    },
  }
}
