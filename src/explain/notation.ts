/**
 * How moves are written. Every move named in a sentence is tagged with its squares,
 * so the screen can highlight it. Saved games and PGN never pass through here.
 */
import { Chess, type Color, type Move } from 'chess.js'
import { winChance, type Quality, QUALITY_NAMES, QUALITY_SYMBOLS } from '../analysis/grade'
import { MATE_SCORE } from '../engine/uciParse'
import { COLORS, PIECES } from './words'

/** Plain words, or standard chess notation. */
export type Style = 'plain' | 'chess'

/** Who is reading. */
export interface Voice {
  style: Style
  /** The user's color. Left out when the user is not one of the players. */
  viewer?: Color
  /** Highlighting a move also shows the position it was played in. */
  preview?: boolean
}

export const PLAIN: Voice = { style: 'plain' }

export const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/**
 * A move in words, starting in lower case. `short` leaves out the starting square
 * when no other piece of the same kind could go there.
 */
export function moveWords(chess: Chess, move: Move, short = false): string {
  const check = move.san.endsWith('#') ? ', checkmate' : move.san.endsWith('+') ? ', check' : ''
  if (move.isKingsideCastle()) return `castle on the king's side${check}`
  if (move.isQueensideCastle()) return `castle on the queen's side${check}`

  const piece = PIECES[move.piece]
  const alone = !chess
    .moves({ verbose: true })
    .some((other) => other.piece === move.piece && other.to === move.to && other.from !== move.from)
  const becoming = move.promotion ? `, becoming a ${PIECES[move.promotion]}` : ''
  if (move.isEnPassant()) {
    // The pawn taken is beside the moving pawn, not on the square it goes to.
    return `pawn from ${move.from} captures the pawn on ${move.to[0]}${move.from[1]} and moves to ${move.to}${check}`
  }
  if (move.captured) {
    const from = alone ? '' : ` from ${move.from}`
    return `${piece}${from} captures the ${PIECES[move.captured]} on ${move.to}${becoming}${check}`
  }
  const from = short && alone ? '' : ` from ${move.from}`
  return `${piece}${from} to ${move.to}${becoming}${check}`
}

/** A move named in a sentence, with what is needed to highlight it. */
export interface MoveTag {
  text: string
  /** Starting and target square, e.g. "g1f3". */
  squares: string
  san: string
  /** Position to show while it is highlighted. */
  fen?: string
}

const OPEN = '⟦'
const SPLIT = '¦'
const CLOSE = '⟧'
const TAG = /⟦([^¦⟧]*)¦([^¦⟧]*)¦([^¦⟧]*)(?:¦([^⟧]*))?⟧/g

const tag = ({ text, squares, san, fen }: MoveTag) =>
  `${OPEN}${[text, squares, san, ...(fen ? [fen] : [])].join(SPLIT)}${CLOSE}`

/** The sentence without its tags. */
export const stripTags = (text: string) => text.replace(TAG, '$1')

/** Splits a tagged sentence into plain stretches and moves. */
export function segments(text: string): (string | MoveTag)[] {
  const found: (string | MoveTag)[] = []
  let end = 0
  for (const match of text.matchAll(TAG)) {
    if (match.index > end) found.push(text.slice(end, match.index))
    const [, words, squares, san, fen] = match
    found.push({ text: words, squares, san, fen })
    end = match.index + match[0].length
  }
  if (end < text.length) found.push(text.slice(end))
  return found
}

/** Every move named in the sentences. */
export const tagsIn = (texts: string[]): MoveTag[] =>
  texts.flatMap((text) => segments(text).filter((part): part is MoveTag => typeof part !== 'string'))

export interface SayOptions {
  /** For the start of a sentence or a button. */
  capital?: boolean
  short?: boolean
}

/** The move `san`, played in the position `fen`. */
export function sayMove(fen: string, san: string, voice: Voice, options: SayOptions = {}): string {
  const chess = new Chess(fen)
  const move = new Chess(fen).move(san)
  let text: string
  if (voice.style === 'chess') text = move.san
  else {
    text = moveWords(chess, move, options.short)
    if (options.capital) text = capital(text)
  }
  return tag({ text, squares: move.from + move.to, san: move.san, fen: voice.preview ? fen : undefined })
}

export function fenAfter(fen: string, ...sans: string[]): string {
  const chess = new Chess(fen)
  for (const san of sans) chess.move(san)
  return chess.fen()
}

/** "you", "your opponent", or the color's name when the user is not playing. */
export const nameOf = (color: Color, voice: Voice) =>
  voice.viewer === undefined ? COLORS[color] : color === voice.viewer ? 'you' : 'your opponent'

export const ownerOf = (color: Color, voice: Voice) =>
  voice.viewer === undefined ? `${COLORS[color]}'s` : color === voice.viewer ? 'your' : "your opponent's"

/** Present tense to go with `nameOf`: "you win", "White wins". */
export const verbFor = (color: Color, voice: Voice, base: string) =>
  color === voice.viewer ? base : base === 'have' ? 'has' : `${base}s`

/** One move of a line, with who makes it. */
export interface Step {
  who: string
  move: string
}

/** The moves of a line played from `fen`, in order. */
export function steps(fen: string, sans: string[], voice: Voice): Step[] {
  const chess = new Chess(fen)
  return sans.map((san) => {
    const color = chess.turn()
    const who = voice.viewer === undefined ? COLORS[color] : color === voice.viewer ? 'You' : 'Opponent'
    const move = sayMove(chess.fen(), san, voice, { short: true })
    chess.move(san)
    return { who, move }
  })
}

/** A line as one sentence: "1. You: pawn to d4. 2. Opponent: bishop to b7." */
export function stepsText(line: Step[], style: Style): string {
  if (style === 'chess') return line.map((s) => s.move).join(' ')
  return line.map((s, i) => `${i + 1}. ${s.who}: ${s.move}.`).join(' ')
}

const PLAIN_QUALITIES: Record<Quality, string> = {
  best: 'Best move',
  good: 'Good move',
  inaccuracy: 'Small mistake',
  mistake: 'Mistake',
  blunder: 'Big mistake',
}

const PLAIN_SYMBOLS: Record<Quality, string> = {
  best: '★',
  good: '✓',
  inaccuracy: '•',
  mistake: '✗',
  blunder: '✗✗',
}

export const qualityName = (quality: Quality, style: Style) =>
  (style === 'plain' ? PLAIN_QUALITIES : QUALITY_NAMES)[quality]

export const qualitySymbol = (quality: Quality, style: Style) =>
  (style === 'plain' ? PLAIN_SYMBOLS : QUALITY_SYMBOLS)[quality]

/** The evaluation of a position in words. `score` is for the side to move. */
export function chancesText(score: number, sideToMove: Color): string {
  const white = sideToMove === 'w' ? score : -score
  if (Math.abs(white) > MATE_SCORE - 1000) {
    const moves = MATE_SCORE - Math.abs(white)
    const winner = white > 0 || (moves === 0 && sideToMove === 'b') ? 'White' : 'Black'
    return moves === 0 ? `Checkmate: ${winner} won.` : `${winner} can force checkmate in ${moves}.`
  }
  const chance = Math.round(winChance(white))
  return `Winning chances: White ${chance}%, Black ${100 - chance}%.`
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * Tags the known moves in a text written by the AI. In plain style, notation it
 * used anyway is replaced by the words.
 */
export function tagKnownMoves(text: string, known: MoveTag[], style: Style): string {
  const found = new Map<string, MoveTag>()
  for (const move of known) {
    found.set(move.text.toLowerCase(), move)
    // A pawn move such as "e4" is also just the name of a square, so it is left alone.
    if (style === 'plain' && !/^[a-h][1-8]$/.test(move.san)) found.set(move.san.toLowerCase(), move)
  }
  if (!found.size) return text
  const any = [...found.keys()].sort((a, b) => b.length - a.length).map(escape)
  const pattern = new RegExp(`(?<![\\w-])(${any.join('|')})(?![\\w+#-])`, 'gi')
  return text.replace(pattern, (match) => {
    const move = found.get(match.toLowerCase())!
    // Keep the capital the AI wrote at the start of a sentence.
    const words = /^[A-Z]/.test(match) ? capital(move.text) : move.text
    return tag({ ...move, text: style === 'chess' ? match : words })
  })
}
