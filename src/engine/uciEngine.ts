import { parseInfoLine, type Candidate } from './uciParse'

/** The part of a Web Worker that the engine wrapper uses (lets tests supply a fake). */
export interface Transport {
  postMessage(command: string): void
  onmessage: ((event: { data: unknown }) => void) | null
  onerror: ((event: unknown) => void) | null
  terminate(): void
}

export interface SearchRequest {
  /** Moves from the start position in UCI form, so the engine can see repetitions. */
  moves: string[]
  /** FEN the moves were played from, when the game did not begin in the usual position. */
  start?: string
  options: Record<string, string | number | boolean>
  go: { depth: number } | { movetime: number }
}

export interface SearchResult {
  bestMove: string
  /** Latest line for each MultiPV slot, best first. */
  candidates: Candidate[]
}

type Listener = (line: string) => void

export class UciEngine {
  private transport: Transport
  private listeners = new Set<Listener>()
  private failures = new Set<(error: Error) => void>()
  private ready: Promise<void>
  private queue: Promise<unknown> = Promise.resolve()
  private failed: Error | null = null

  constructor(transport: Transport) {
    this.transport = transport
    transport.onmessage = (event) => {
      for (const line of String(event.data).split('\n')) {
        for (const listener of [...this.listeners]) listener(line.trim())
      }
    }
    transport.onerror = () => this.fail(new Error('The chess engine failed to load.'))
    this.ready = this.send(['uci'], 'uciok')
    // The error is reported by whichever search awaits `ready`.
    this.ready.catch(() => {})
  }

  /** Searches run one at a time. Aborting stops a running search and skips a queued one. */
  search(request: SearchRequest, signal?: AbortSignal): Promise<SearchResult> {
    const run = this.queue.then(() => this.runSearch(request, signal))
    this.queue = run.catch(() => {})
    return run
  }

  dispose() {
    this.fail(new Error('Engine closed.'))
    this.transport.terminate()
  }

  private async runSearch(request: SearchRequest, signal?: AbortSignal): Promise<SearchResult> {
    await this.ready
    signal?.throwIfAborted()

    const setup = Object.entries(request.options).map(
      ([name, value]) => `setoption name ${name} value ${value}`,
    )
    await this.send([...setup, 'isready'], 'readyok')
    signal?.throwIfAborted()

    const slots = new Map<number, Candidate>()
    const base = request.start ? `fen ${request.start}` : 'startpos'
    const position = request.moves.length ? `position ${base} moves ${request.moves.join(' ')}` : `position ${base}`
    const go = 'depth' in request.go ? `go depth ${request.go.depth}` : `go movetime ${request.go.movetime}`

    const stop = () => this.transport.postMessage('stop')
    signal?.addEventListener('abort', stop)
    let bestMove = ''
    try {
      await this.send([position, go], 'bestmove', (line) => {
        const info = parseInfoLine(line)
        if (info) slots.set(info.multipv, info)
        if (line.startsWith('bestmove')) bestMove = line.split(/\s+/)[1] ?? ''
      })
    } finally {
      signal?.removeEventListener('abort', stop)
    }
    signal?.throwIfAborted()

    return { bestMove, candidates: [...slots.values()].sort((a, b) => a.multipv - b.multipv) }
  }

  /** Sends commands and resolves on the first reply line starting with `until`. */
  private send(commands: string[], until: string, onLine?: Listener): Promise<void> {
    return new Promise((resolve, reject) => {
      if (this.failed) return reject(this.failed)
      const done = () => {
        this.listeners.delete(listener)
        this.failures.delete(onFailure)
      }
      const listener: Listener = (line) => {
        onLine?.(line)
        if (line === until || line.startsWith(`${until} `)) {
          done()
          resolve()
        }
      }
      const onFailure = (error: Error) => {
        done()
        reject(error)
      }
      this.listeners.add(listener)
      this.failures.add(onFailure)
      for (const command of commands) this.transport.postMessage(command)
    })
  }

  private fail(error: Error) {
    this.failed = error
    for (const reject of [...this.failures]) reject(error)
  }
}

export function createStockfish(): UciEngine {
  const worker = new Worker(`${import.meta.env.BASE_URL}engine/stockfish-19-lite-single.js`)
  return new UciEngine(worker as unknown as Transport)
}
