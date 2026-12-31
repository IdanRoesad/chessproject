import { describe, expect, it } from 'vitest'
import { UciEngine, type Transport } from './uciEngine'
import { MATE_SCORE, parseInfoLine } from './uciParse'

class FakeEngine implements Transport {
  sent: string[] = []
  onmessage: Transport['onmessage'] = null
  onerror: Transport['onerror'] = null
  /** When false, "go" is not answered until "stop" arrives. */
  answers = true

  postMessage(command: string) {
    this.sent.push(command)
    if (command === 'uci') this.reply('uciok')
    if (command === 'isready') this.reply('readyok')
    if (command.startsWith('go') && this.answers) {
      this.reply('info depth 1 multipv 1 score cp 20 pv e2e4 e7e5')
      this.reply('bestmove e2e4 ponder e7e5')
    }
    if (command === 'stop') this.reply('bestmove a2a3')
  }
  reply(line: string) {
    queueMicrotask(() => this.onmessage?.({ data: line }))
  }
  terminate() {}
}

const request = { moves: ['d2d4'], options: { MultiPV: 1 }, go: { depth: 1 } }

describe('UciEngine', () => {
  it('sends options and position, then returns the best move and candidates', async () => {
    const fake = new FakeEngine()
    const found = await new UciEngine(fake).search(request)
    expect(found.bestMove).toBe('e2e4')
    expect(found.candidates[0]).toMatchObject({ move: 'e2e4', score: 20 })
    expect(fake.sent).toContain('setoption name MultiPV value 1')
    expect(fake.sent).toContain('position startpos moves d2d4')
  })

  it('starts from a given position when the game did not begin in the usual one', async () => {
    const fake = new FakeEngine()
    const fen = '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1'
    await new UciEngine(fake).search({ ...request, start: fen })
    expect(fake.sent).toContain(`position fen ${fen} moves d2d4`)
    const again = new FakeEngine()
    await new UciEngine(again).search({ ...request, moves: [], start: fen })
    expect(again.sent).toContain(`position fen ${fen}`)
  })

  it('stops an aborted search and still runs the next one', async () => {
    const fake = new FakeEngine()
    fake.answers = false
    const engine = new UciEngine(fake)
    const abort = new AbortController()
    const first = engine.search(request, abort.signal)
    await new Promise((r) => setTimeout(r, 0))
    abort.abort()
    await expect(first).rejects.toThrow()
    expect(fake.sent).toContain('stop')

    fake.answers = true
    await expect(engine.search(request)).resolves.toMatchObject({ bestMove: 'e2e4' })
  })

  it('rejects when the worker fails to load', async () => {
    const silent: Transport = { postMessage() {}, terminate() {}, onmessage: null, onerror: null }
    const engine = new UciEngine(silent)
    const search = engine.search(request)
    silent.onerror?.(new Event('error'))
    await expect(search).rejects.toThrow('failed to load')
  })
})

describe('parseInfoLine', () => {
  it('maps mate scores beyond any centipawn value', () => {
    expect(parseInfoLine('info depth 5 score mate 2 pv h5f7')?.score).toBe(MATE_SCORE - 2)
    expect(parseInfoLine('info depth 5 score mate -1 pv g8h8')?.score).toBe(-MATE_SCORE + 1)
  })

  it('ignores bound-only and unscored lines', () => {
    expect(parseInfoLine('info depth 5 score cp 10 lowerbound pv e2e4')).toBeNull()
    expect(parseInfoLine('info string NNUE evaluation enabled')).toBeNull()
  })
})
