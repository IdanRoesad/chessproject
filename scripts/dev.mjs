// Runs the web app and the local AI server together. Ctrl+C stops both.
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('..', import.meta.url)))

const start = (args) => spawn(process.execPath, args, { stdio: 'inherit' })

const server = start(['--env-file-if-exists=.env', 'server/index.ts'])
const web = start(['node_modules/vite/bin/vite.js'])

// The app works without the AI server, so only the web app ending stops everything.
server.on('exit', (code) => code && console.error('The AI server stopped; AI explanations are unavailable.'))
web.on('exit', (code) => {
  server.kill()
  process.exit(code ?? 0)
})
