import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { defaultPieces } from 'react-chessboard'
import { BOARD_DEPTH, type BoardAnalysis } from '../analysis/board'
import { formatScore, winChance } from '../analysis/grade'
import { chancesText, sayMove, steps } from '../explain/notation'
import { RATING_DEFAULT } from '../engine/levels'
import { gameResult, legalTargets, lineToSan, needsPromotion, replay, legalUciMoves, type Promotion } from '../game/rules'
import { back, forward, goTo, newLine, playMove, type Line } from '../setup/line'
import {
  ALL_CASTLING,
  allowedCastling,
  emptySetup,
  endOfGame,
  enPassantChoices,
  parseFen,
  parsePgn,
  pieceName,
  setupOf,
  standardSetup,
  tidy,
  toChess,
  toFen,
  validate,
  START_FEN,
  type Castling,
  type PieceCode,
  type Setup,
} from '../setup/position'
import { newPosition, type SavedPosition } from '../setup/saved'
import { savePosition } from '../storage/db'
import { Board } from './Board'
import { ExplanationView } from './ExplanationView'
import { PlayOnPanel } from './PlayOnPanel'
import type { BoardRequest } from './ReviewScreen'
import { QualityLine } from './QualityLine'
import { Rich, Steps } from './Rich'
import { SavedPositions } from './SavedPositions'
import { useBoardAnalysis } from './useBoardAnalysis'
import { useBoardGuide } from './useBoardGuide'
import { useKeys } from './useKeys'
import { usePlayOn } from './usePlayOn'
import { useStoredFlag } from './useStoredFlag'
import { useVoice } from './useStyle'
import type { Preview } from './WhyThisMove'

const PROMOTIONS: [Promotion, string][] = [
  ['q', 'Queen'],
  ['r', 'Rook'],
  ['b', 'Bishop'],
  ['n', 'Knight'],
]

const TRAY: PieceCode[][] = [
  ['wK', 'wQ', 'wR', 'wB', 'wN', 'wP'],
  ['bK', 'bQ', 'bR', 'bB', 'bN', 'bP'],
]

type Tool = PieceCode | 'erase' | null

const RIGHTS: [keyof Castling, string][] = [
  ['K', 'White, kingside'],
  ['Q', 'White, queenside'],
  ['k', 'Black, kingside'],
  ['q', 'Black, queenside'],
]

const CHECKED = 'rgba(40, 120, 220, 0.45)'

interface Props {
  /** False while another screen is shown. */
  active: boolean
  /** The moves of the game in progress on the Play screen, in UCI form. */
  currentGame: string[]
  /** A position sent from another screen. */
  request: BoardRequest | null
}

/** Sets up any position, then analyzes it, plays on from it, and saves it. */
export function AnalysisScreen({ active, currentGame, request }: Props) {
  // ----- the position being set up -----
  const [raw, setRaw] = useState<Setup>(standardSetup)
  /** Castling the user chose by hand; null follows what the pieces allow. */
  const [chosen, setChosen] = useState<Castling | null>(null)
  const [origin, setOrigin] = useState<{ setup: Setup; chosen: Castling | null }>({ setup: standardSetup(), chosen: null })
  const [tool, setTool] = useState<Tool>(null)
  const [flipped, setFlipped] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [fenText, setFenText] = useState('')
  const [pgnText, setPgnText] = useState('')
  const [copied, setCopied] = useState(false)

  const setup = useMemo(() => tidy({ ...raw, castling: chosen ?? ALL_CASTLING }), [raw, chosen])
  const problems = useMemo(() => validate(setup), [setup])

  // ----- the line being analyzed; null while the position is being set up -----
  const [line, setLine] = useState<Line | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [promotion, setPromotion] = useState<{ from: string; to: string } | null>(null)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [guideOn, setGuideOn] = useStoredFlag('guide')

  const start = line?.start ?? START_FEN
  const moves = useMemo(() => line?.moves ?? [], [line])
  const chess = useMemo(() => replay(moves, start), [moves, start])
  const analyzing = line !== null
  const voice = useVoice()

  const evaluation = useBoardAnalysis(start, moves, active && analyzing)
  const guide = useBoardGuide(start, moves, active && analyzing && guideOn)
  const playOn = usePlayOn(chess, start, moves, (move) => setLine((current) => current && playMove(current, move)))
  useEffect(() => {
    if (!active && !playOn.paused) playOn.pause()
  }, [active])

  // ----- saving -----
  const [saved, setSaved] = useState<{ id: string | null; name: string; notes: string }>({ id: null, name: '', notes: '' })
  const [version, setVersion] = useState(0)
  const [saveMessage, setSaveMessage] = useState<string | null>(null)

  // ----- editing the setup -----
  const changePieces = (pieces: Record<string, PieceCode>) => setRaw((current) => ({ ...current, pieces }))

  const place = (square: string) => {
    if (!tool) return
    const pieces = { ...setup.pieces }
    if (tool === 'erase' || pieces[square] === tool) delete pieces[square]
    else pieces[square] = tool
    changePieces(pieces)
  }

  const startFrom = (next: Setup, nextChosen: Castling | null, message: string | null = null) => {
    setRaw(next)
    setChosen(nextChosen)
    setOrigin({ setup: next, chosen: nextChosen })
    setNotice(message)
    setLine(null)
    playOn.stop()
    setSaved((current) => ({ ...current, id: null }))
  }

  /** Reads a position into the board. It is analyzed straight away only if `analyze` is set and it is legal. */
  const loadFen = (text: string, analyze: boolean) => {
    const parsed = parseFen(text)
    if ('error' in parsed) return setNotice(parsed.error)
    const fitted = tidy(parsed.setup)
    const dropped =
      toFen(fitted) === toFen(parsed.setup)
        ? null
        : 'Some castling rights or the en passant square did not fit the pieces, so they were removed.'
    startFrom(parsed.setup, parsed.setup.castling, dropped)
    if (analyze && !validate(fitted).length) {
      enter(toFen(fitted), [])
      // Entering the analysis clears notices, so this one is said afterwards.
      setNotice(dropped)
    }
    setFenText('')
  }

  const loadPgn = () => {
    const loaded = parsePgn(pgnText)
    if ('error' in loaded) return setNotice(loaded.error)
    setNotice(null)
    setPgnText('')
    enter(loaded.start, loaded.moves, loaded.moves.length)
  }

  const copyFen = () => {
    const text = analyzing ? chess.fen() : toFen(setup)
    navigator.clipboard.writeText(text).then(
      () => {
        setCopied(true)
        setTimeout(() => setCopied(false), 1500)
      },
      () => setNotice('The FEN could not be copied. Select it in the box and copy it by hand.'),
    )
  }

  /** Puts a position (and moves tried from it) on the analysis board. */
  const enter = (fen: string, all: string[], shown = 0, id: string | null = null, name = '', notes = '') => {
    const parsed = parseFen(fen)
    if ('setup' in parsed) {
      setRaw(parsed.setup)
      setChosen(parsed.setup.castling)
      setOrigin({ setup: parsed.setup, chosen: parsed.setup.castling })
    }
    setLine(newLine(fen, all, shown))
    setSelected(null)
    setPromotion(null)
    setPreview(null)
    setNotice(null)
    playOn.stop()
    setSaved({ id, name, notes })
    setSaveMessage(null)
  }

  useEffect(() => {
    if (!request) return
    enter(request.start, request.moves, request.moves.length)
    const turn = replay(request.moves, request.start).turn()
    setFlipped(turn === 'b')
    // The user takes the side to move; the panel allows a different choice.
    if (request.play) playOn.begin(turn === 'w' ? { w: null, b: RATING_DEFAULT } : { w: RATING_DEFAULT, b: null })
  }, [request])

  const analyze = () => {
    const loaded = toChess(setup)
    if ('chess' in loaded) enter(loaded.chess.fen(), [])
  }

  /** Goes back to setting the position up, from the position now on the board. */
  const edit = () => {
    const next = setupOf(chess)
    setRaw(next)
    setChosen(next.castling)
    setOrigin({ setup: next, chosen: next.castling })
    setLine(null)
    setPreview(null)
    playOn.stop()
    setSaved((current) => ({ ...current, id: null }))
  }

  // ----- moving in the analysis -----
  const makeMove = (move: string) => {
    setSelected(null)
    setPromotion(null)
    if (!legalUciMoves(chess).includes(move)) return false
    setPreview(null)
    setLine((current) => current && playMove(current, move))
    return true
  }

  const canMove = analyzing && playOn.userMoves && !playOn.over && !promotion && !preview

  const attempt = (from: string, to: string) => {
    setSelected(null)
    if (!legalTargets(chess, from).includes(to)) return false
    if (needsPromotion(chess, from, to)) {
      setPromotion({ from, to })
      return false
    }
    return makeMove(from + to)
  }

  const onSquareClick = (square: string) => {
    if (!canMove) return
    if (selected && legalTargets(chess, selected).includes(square)) attempt(selected, square)
    else setSelected(square !== selected && legalTargets(chess, square).length ? square : null)
  }

  /** Steps through the line. A running game is paused first. */
  const travel = (change: (line: Line) => Line) => () => {
    if (playOn.players && !playOn.paused) playOn.pause()
    setSelected(null)
    setPromotion(null)
    setLine((current) => current && change(current))
  }
  const goBack = travel(back)
  const goForward = travel(forward)
  useKeys(
    { ArrowLeft: goBack, ArrowRight: goForward },
    active && analyzing && (!preview || preview.arrows !== undefined),
  )

  // ----- what the board shows -----
  const squareStyles: Record<string, CSSProperties> = {}
  const lastMove = chess.history({ verbose: true }).at(-1)
  const best = evaluation.analysis?.lines[0]?.move
  let arrows = best && !playOn.players ? [{ startSquare: best.slice(0, 2), endSquare: best.slice(2, 4), color: 'rgba(47, 143, 91, 0.8)' }] : []
  if (analyzing) {
    if (lastMove) squareStyles[lastMove.from] = squareStyles[lastMove.to] = { background: 'rgba(255, 214, 10, 0.4)' }
    if (selected && canMove) {
      squareStyles[selected] = { background: CHECKED }
      for (const to of legalTargets(chess, selected)) {
        squareStyles[to] = { ...squareStyles[to], boxShadow: 'inset 0 0 0 4px rgba(40, 120, 220, 0.6)' }
      }
    }
    if (preview) {
      for (const square of Object.keys(squareStyles)) delete squareStyles[square]
      if (preview.from && preview.to) squareStyles[preview.from] = squareStyles[preview.to] = { background: 'rgba(40, 160, 120, 0.4)' }
      arrows = preview.arrows ?? []
    }
  }

  const orientation = flipped ? 'black' : 'white'
  const position = analyzing ? (preview?.fen ?? chess.fen()) : toFen(setup)

  const status = (() => {
    if (!analyzing) return problems.length ? 'This position is not legal yet. See below.' : 'Place pieces, then press "Analyze this position".'
    const side = chess.turn() === 'w' ? 'White' : 'Black'
    return endOfGame(chess) ?? gameResult(chess) ?? `${side} to move${chess.isCheck() ? ', in check' : ''}.`
  })()

  // ----- saving -----
  const save = (asNew: boolean) => {
    const fields = {
      name: saved.name,
      notes: saved.notes,
      start: analyzing ? start : toFen(setup),
      moves,
      shown: moves.length,
    }
    const id = asNew ? undefined : (saved.id ?? undefined)
    const record: SavedPosition = newPosition(fields, id)
    savePosition(record).then(
      () => {
        setSaved({ id: record.id, name: record.name, notes: record.notes })
        setVersion((n) => n + 1)
        setSaveMessage(`Saved as "${record.name}".`)
      },
      () => setSaveMessage('This position could not be saved in the browser.'),
    )
  }

  const canSave = analyzing || problems.length === 0

  // ----- rendering -----
  const onPieceDrop = ({ piece, sourceSquare, targetSquare }: { piece: { pieceType: string }; sourceSquare: string; targetSquare: string | null }) => {
    if (analyzing) return targetSquare !== null && canMove && attempt(sourceSquare, targetSquare)
    const pieces = { ...setup.pieces }
    delete pieces[sourceSquare]
    // Dropped off the board: the piece is removed.
    if (targetSquare) pieces[targetSquare] = piece.pieceType
    changePieces(pieces)
    return true
  }

  const sans = chess.history()
  const firstPly = analyzing ? plyOf(start) : 0

  return (
    <main>
      <div className="board">
        <Board
          options={{
            id: 'analysis',
            position,
            boardOrientation: orientation,
            squareStyles,
            arrows,
            allowDragging: analyzing ? canMove : true,
            allowDragOffBoard: !analyzing,
            onPieceDrop,
            onSquareClick: ({ square }) => (analyzing ? onSquareClick(square) : place(square)),
          }}
        />
        {preview && <p className="status preview">{preview.note ?? 'Showing what may happen next, not the board.'}</p>}
        {analyzing && (
          <div className="row controls">
            <button onClick={goBack} disabled={!moves.length}>
              ◀ Back
            </button>
            <button onClick={goForward} disabled={!line?.ahead.length}>
              Forward ▶
            </button>
            <button onClick={() => setFlipped((f) => !f)}>Flip board</button>
            <span className="hint">Arrow keys also work.</span>
          </div>
        )}
      </div>

      <aside>
        <p className="status" role="status">
          {status}
        </p>
        {notice && <p className="status error">{notice}</p>}

        {promotion && (
          <section className="card">
            <h2>Promote to</h2>
            <div className="row">
              {PROMOTIONS.map(([piece, name]) => (
                <button key={piece} onClick={() => makeMove(promotion.from + promotion.to + piece)}>
                  {name}
                </button>
              ))}
              <button onClick={() => setPromotion(null)}>Cancel</button>
            </div>
          </section>
        )}

        {!analyzing && (
          <SetupPanels
            setup={setup}
            raw={raw}
            tool={tool}
            onTool={setTool}
            onStartFrom={(next) => startFrom(next, null)}
            onClear={() => {
              setRaw(emptySetup())
              setChosen(null)
              setNotice(null)
            }}
            onReset={() => {
              setRaw(origin.setup)
              setChosen(origin.chosen)
              setNotice(null)
            }}
            onFlip={() => setFlipped((f) => !f)}
            onTurn={(turn) => setRaw((current) => ({ ...current, turn }))}
            chosen={chosen}
            onCastling={(next) => setChosen(next)}
            onEnPassant={(square) => setRaw((current) => ({ ...current, enPassant: square }))}
            hasGame={currentGame.length > 0}
            onGame={() => enter(START_FEN, currentGame, currentGame.length)}
          />
        )}

        {!analyzing && problems.length > 0 && (
          <section className="card problems">
            <h2>Fix these first</h2>
            <ul className="reasons">
              {problems.map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          </section>
        )}

        {!analyzing && (
          <button className="primary" disabled={problems.length > 0} onClick={analyze}>
            Analyze this position
          </button>
        )}

        {analyzing && (
          <>
            <section className="card">
              <h2>Evaluation</h2>
              {evaluation.error && <p className="line error">{evaluation.error}</p>}
              {!evaluation.error && !evaluation.analysis && <p className="hint">Analyzing…</p>}
              {evaluation.analysis && (
                <Evaluation
                  analysis={evaluation.analysis}
                  fen={chess.fen()}
                  turn={chess.turn()}
                  ended={endOfGame(chess) ?? gameResult(chess)}
                />
              )}
            </section>

            <section className="card">
              <label className="choice">
                <input type="checkbox" checked={guideOn} onChange={(e) => setGuideOn(e.target.checked)} />
                <strong>Guide: explain the last move</strong>
              </label>
              {guideOn && (
                <div className="guide" aria-live="polite">
                  {guide.error && <p className="line error">{guide.error}</p>}
                  {!guide.error && !guide.result && !gameResult(chess) && <p className="hint">Analyzing…</p>}
                  {gameResult(chess) && !moves.length && <p className="hint">The game is already over here.</p>}
                  {guide.result && (
                    <>
                      <h2>
                        {guide.suggested ? "The computer's choice here: " : 'Last move: '}
                        <Rich
                          text={sayMove(guide.result.facts.fen, guide.result.facts.played, voice, { capital: true })}
                        />
                      </h2>
                      {!guide.suggested && (
                        <QualityLine
                          grade={guide.result.grade}
                          whose={guide.result.facts.mover === 'w' ? "White's" : "Black's"}
                        />
                      )}
                      <ExplanationView
                        key={`${start}|${guide.moves.join(' ')}`}
                        facts={guide.result.facts}
                        index={firstPly + guide.moves.length - 1}
                        noReason="No clear reason was found for this position."
                        why={
                          guide.result.before.best
                            ? {
                                moves: guide.moves,
                                best: guide.result.before.best,
                                after: guide.result.after,
                                onPreview: setPreview,
                                keys: active,
                                start,
                                offset: firstPly,
                              }
                            : null
                        }
                      />
                    </>
                  )}
                </div>
              )}
            </section>

            <PlayOnPanel
              playOn={playOn}
              onBegin={(players) => {
                setPreview(null)
                setFlipped(players.w !== null && players.b === null ? true : false)
                setSelected(null)
                playOn.begin(players)
              }}
            />

            {sans.length > 0 || line!.ahead.length > 0 ? (
              <section className="card">
                <h2>Moves from here</h2>
                <LineList
                  start={start}
                  moves={[...moves, ...(line?.ahead ?? [])]}
                  ply={moves.length}
                  onSelect={(ply) => travel((current) => goTo(current, ply))()}
                />
              </section>
            ) : null}

            <section className="card">
              <div className="row">
                <button onClick={edit}>Edit this position</button>
                <button onClick={copyFen}>{copied ? 'Copied' : 'Copy FEN'}</button>
              </div>
              <input readOnly aria-label="FEN of the position on the board" value={chess.fen()} onFocus={(e) => e.target.select()} />
            </section>
          </>
        )}

        <LoadPanel
          fenText={fenText}
          onFen={setFenText}
          onLoadFen={() => loadFen(fenText, analyzing)}
          pgnText={pgnText}
          onPgn={setPgnText}
          onLoadPgn={loadPgn}
          setupFen={toFen(setup)}
          analyzing={analyzing}
          onCopy={copyFen}
          copied={copied}
        />

        {canSave && (
          <section className="card">
            <h2>Save this position</h2>
            <label>
              Name
              <input
                value={saved.name}
                placeholder="Untitled position"
                onChange={(e) => setSaved({ ...saved, name: e.target.value })}
              />
            </label>
            <label>
              Notes
              <textarea
                rows={3}
                value={saved.notes}
                placeholder="What to remember about it"
                onChange={(e) => setSaved({ ...saved, notes: e.target.value })}
              />
            </label>
            <div className="row">
              <button className="primary" onClick={() => save(false)}>
                {saved.id ? 'Update saved position' : 'Save position'}
              </button>
              {saved.id && <button onClick={() => save(true)}>Save as new</button>}
            </div>
            {saveMessage && <p className="hint">{saveMessage}</p>}
          </section>
        )}

        <SavedPositions
          version={version}
          currentId={saved.id}
          onOpen={(position) => enter(position.start, position.moves, position.shown, position.id, position.name, position.notes)}
          onDeleted={(id) => setSaved((current) => (current.id === id ? { ...current, id: null } : current))}
        />
      </aside>
    </main>
  )
}

/** Half-moves played before the position, for numbering moves from a custom start. */
function plyOf(fen: string): number {
  const parsed = parseFen(fen)
  return 'setup' in parsed ? 2 * (parsed.setup.fullmove - 1) + (parsed.setup.turn === 'b' ? 1 : 0) : 0
}

// ----- the pieces of the screen -----

interface SetupPanelsProps {
  setup: Setup
  raw: Setup
  tool: Tool
  onTool: (tool: Tool) => void
  onStartFrom: (setup: Setup) => void
  onClear: () => void
  onReset: () => void
  onFlip: () => void
  onTurn: (turn: 'w' | 'b') => void
  chosen: Castling | null
  onCastling: (castling: Castling) => void
  onEnPassant: (square: string | null) => void
  hasGame: boolean
  onGame: () => void
}

function SetupPanels({ setup, tool, onTool, onStartFrom, onClear, onReset, onFlip, onTurn, onCastling, onEnPassant, hasGame, onGame }: SetupPanelsProps) {
  const allowed = allowedCastling(setup.pieces)
  const choices = enPassantChoices(setup)
  return (
    <>
      <section className="card">
        <h2>Start from</h2>
        <div className="row">
          <button onClick={() => onStartFrom(standardSetup())}>Standard position</button>
          <button onClick={() => onStartFrom(emptySetup())}>Empty board</button>
          <button onClick={onGame} disabled={!hasGame} title={hasGame ? undefined : 'Make a move on the Play screen first'}>
            My current game
          </button>
        </div>
      </section>

      <section className="card">
        <h2>Pieces</h2>
        <p className="hint">
          Click a piece, then click squares to place it (click again to remove). Drag pieces to move them, or off the board to remove them.
        </p>
        <div className="tray">
          {TRAY.map((row) => (
            <div key={row[0]} className="row">
              {row.map((piece) => (
                <button
                  key={piece}
                  className="piece"
                  aria-pressed={tool === piece}
                  aria-label={pieceName(piece)}
                  title={pieceName(piece)}
                  onClick={() => onTool(tool === piece ? null : piece)}
                >
                  {defaultPieces[piece]({ svgStyle: { width: '100%', height: '100%' } })}
                </button>
              ))}
            </div>
          ))}
        </div>
        <div className="row">
          <button aria-pressed={tool === 'erase'} onClick={() => onTool(tool === 'erase' ? null : 'erase')}>
            Eraser
          </button>
          <button onClick={onClear}>Clear board</button>
          <button onClick={onReset}>Reset</button>
          <button onClick={onFlip}>Flip board</button>
        </div>
      </section>

      <section className="card">
        <h2>Whose move, castling, en passant</h2>
        <fieldset>
          <legend>Next to move</legend>
          {(['w', 'b'] as const).map((turn) => (
            <label key={turn} className="choice">
              <input type="radio" name="turn" checked={setup.turn === turn} onChange={() => onTurn(turn)} />
              {turn === 'w' ? 'White' : 'Black'}
            </label>
          ))}
        </fieldset>
        <fieldset className="stack">
          <legend>Castling still allowed</legend>
          {RIGHTS.map(([right, text]) => (
            <label key={right} className="choice">
              <input
                type="checkbox"
                checked={setup.castling[right]}
                disabled={!allowed[right]}
                onChange={(e) => onCastling({ ...setup.castling, [right]: e.target.checked })}
              />
              {text}
              {!allowed[right] && <span className="hint"> (king or rook is not on its square)</span>}
            </label>
          ))}
        </fieldset>
        <label>
          En passant square{' '}
          <select value={setup.enPassant ?? ''} onChange={(e) => onEnPassant(e.target.value || null)}>
            <option value="">None</option>
            {choices.map((square) => (
              <option key={square} value={square}>
                {square}
              </option>
            ))}
          </select>
        </label>
        {choices.length === 0 && (
          <p className="hint">Offered when a pawn could capture one that just moved two squares.</p>
        )}
      </section>
    </>
  )
}

interface LoadProps {
  fenText: string
  onFen: (text: string) => void
  onLoadFen: () => void
  pgnText: string
  onPgn: (text: string) => void
  onLoadPgn: () => void
  setupFen: string
  analyzing: boolean
  onCopy: () => void
  copied: boolean
}

function LoadPanel({ fenText, onFen, onLoadFen, pgnText, onPgn, onLoadPgn, setupFen, analyzing, onCopy, copied }: LoadProps) {
  return (
    <section className="card">
      <h2>Load a position or game</h2>
      <label>
        FEN
        <input value={fenText} placeholder="Paste a FEN here" onChange={(e) => onFen(e.target.value)} />
      </label>
      <div className="row">
        <button onClick={onLoadFen} disabled={!fenText.trim()}>
          Load FEN
        </button>
        {!analyzing && <button onClick={onCopy}>{copied ? 'Copied' : 'Copy FEN'}</button>}
      </div>
      {!analyzing && <input readOnly aria-label="FEN of the position being set up" value={setupFen} onFocus={(e) => e.target.select()} />}
      <label>
        PGN
        <textarea rows={3} value={pgnText} placeholder="Paste a game here, then step to any move" onChange={(e) => onPgn(e.target.value)} />
      </label>
      <button onClick={onLoadPgn} disabled={!pgnText.trim()}>
        Load game
      </button>
    </section>
  )
}

function Evaluation({
  analysis,
  fen,
  turn,
  ended,
}: {
  analysis: BoardAnalysis
  fen: string
  turn: 'w' | 'b'
  ended: string | null
}) {
  const voice = useVoice()
  const white = turn === 'w' ? analysis.score : -analysis.score
  const chance = Math.round(winChance(white))
  const sans = (pv: string[]) => lineToSan(replay([], fen), pv.slice(0, 8))
  return (
    <>
      <p className="line">
        <strong>{formatScore(analysis.score, turn)}</strong>{' '}
        <span className="hint">(positive favors White)</span>
      </p>
      <div className="bar" role="img" aria-label={`White ${chance}%, Black ${100 - chance}%`}>
        <div style={{ width: `${chance}%` }} />
      </div>
      <p className="line">{chancesText(analysis.score, turn)}</p>
      {ended && <p className="line">{ended}</p>}
      {analysis.lines.length > 0 && (
        <>
          <h3>Best moves</h3>
          <ol className="best">
            {analysis.lines.map((found, i) => {
              const line = sans(found.pv)
              return (
                <li key={found.move}>
                  <div className="row">
                    <Rich text={sayMove(fen, line[0], voice, { capital: true })} />
                    <span className="hint">{formatScore(found.score, turn)}</span>
                  </div>
                  {line.length > 1 && (
                    <details>
                      <summary>Likely continuation</summary>
                      <Steps steps={steps(fen, line, voice)} voice={voice} />
                    </details>
                  )}
                  {i === 0 && <span className="hint">Green arrow on the board.</span>}
                </li>
              )
            })}
          </ol>
          <p className="hint">Full strength, searched to depth {Math.max(analysis.depth, BOARD_DEPTH)}.</p>
        </>
      )}
    </>
  )
}

function LineList({ start, moves, ply, onSelect }: { start: string; moves: string[]; ply: number; onSelect: (ply: number) => void }) {
  const first = plyOf(start)
  const voice = useVoice()
  const written = useMemo(() => {
    const chess = replay([], start)
    return moves.map((uci) => {
      const fen = chess.fen()
      const { san } = chess.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci.slice(4) || undefined })
      return sayMove(fen, san, voice, { capital: true })
    })
  }, [start, moves.join(' '), voice])
  return (
    <ol className="line-list">
      <li>
        <button className={ply === 0 ? 'move current' : 'move'} onClick={() => onSelect(0)}>
          Start
        </button>
      </li>
      {written.map((text, i) => {
        const number = Math.floor((first + i) / 2) + 1
        const black = (first + i) % 2 === 1
        return (
          <li key={i}>
            <button className={i === ply - 1 ? 'move current' : 'move'} onClick={() => onSelect(i + 1)}>
              {black ? `${number}…` : `${number}.`} <Rich text={text} passive />
            </button>
          </li>
        )
      })}
    </ol>
  )
}
