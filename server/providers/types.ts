export interface Prompt {
  system: string
  text: string
}

/** One AI service. To add another, write a file like gemini.ts and list it in index.ts. */
export interface Provider {
  /** Name of the .env variable holding this provider's API key. */
  keyVariable: string
  defaultModel: string
  generate(prompt: Prompt, model: string, apiKey: string): Promise<string>
}

/** An error whose message is safe and useful to show in the app. */
export class AiError extends Error {
  status: number

  constructor(message: string, status = 502) {
    super(message)
    this.status = status
  }
}
