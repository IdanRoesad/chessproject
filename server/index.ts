import { createServer } from 'node:http'
import { fileURLToPath } from 'node:url'
import { createHandler } from './app.ts'
import { createCache } from './cache.ts'
import { configuredAi } from './providers/index.ts'

// vite.config.ts forwards /api to this address.
const PORT = 8787

const ai = configuredAi(process.env)
const cache = createCache(fileURLToPath(new URL('../.cache/ai.json', import.meta.url)))

createServer(createHandler(ai, cache)).listen(PORT, '127.0.0.1', () => {
  console.log(`AI server on http://127.0.0.1:${PORT} using ${ai.id}`)
})
