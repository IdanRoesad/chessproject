// Copies the single-threaded lite Stockfish build into public/ so the browser can
// load it as a Web Worker. Runs automatically after `npm install`.
import { copyFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const source = join(root, 'node_modules', 'stockfish', 'bin')
const target = join(root, 'public', 'engine')

mkdirSync(target, { recursive: true })
for (const file of ['stockfish-19-lite-single.js', 'stockfish-19-lite-single.wasm']) {
  copyFileSync(join(source, file), join(target, file))
}
console.log('Stockfish copied to public/engine')
