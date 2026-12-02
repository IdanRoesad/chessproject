import type { Color, PieceSymbol } from 'chess.js'
import { other, type Placed } from '../facts/board'
import type { Fact, MoveFacts, Objective } from '../facts/moveFacts'
import type { Tactic } from '../facts/tactics'

export interface Explanation {
  summary: string
  /** Why, one sentence each. Empty when there is nothing to report. */
  reasons: string[]
  /** Contrasts that were detected but are not shown to be the cause. */
  notes: string[]
  objective: string | null
}

export const NO_REASON = 'No clear reason detected. The engine judges this from deeper calculation.'

const PIECES: Record<PieceSymbol, string> = {
  p: 'pawn',
  n: 'knight',
  b: 'bishop',
  r: 'rook',
  q: 'queen',
  k: 'king',
}

const COLORS: Record<Color, string> = { w: 'White', b: 'Black' }

const at = (piece: Placed) => `${PIECES[piece.type]} on ${piece.square}`

const list = (items: string[]) =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`

const points = (n: number) => `${n} ${n === 1 ? 'point' : 'points'} of material`

function tacticText(tactic: Tactic): string {
  if (tactic.type === 'fork') return `forks the ${list(tactic.targets.map(at))}`
  const verb = tactic.type === 'pin' ? 'pins' : 'skewers'
  const link = tactic.type === 'pin' ? 'to' : 'with'
  const behind = tactic.type === 'pin' ? `the ${at(tactic.back)}` : `the ${at(tactic.back)} behind it`
  return `${verb} the ${at(tactic.front)} ${link} ${behind}`
}

function factText(fact: Fact, mover: Color): string {
  const side = COLORS[mover]
  const enemy = COLORS[other(mover)]
  switch (fact.kind) {
    case 'allowsMate':
      return `It lets ${enemy} force mate in ${fact.mateIn}: ${fact.line.join(' ')}.`
    case 'missedMate':
      return `${fact.move} started a forced mate in ${fact.mateIn}.`
    case 'leavesHanging':
      return `The ${PIECES[fact.piece]} on ${fact.square} ${
        fact.defended ? 'is not defended well enough' : 'is undefended'
      }: ${enemy} can play ${fact.reply}.`
    case 'allowsTactic':
      return `It allows ${fact.reply}, which ${tacticText(fact.tactic)}.`
    case 'losesMaterial':
      return `In the expected line ${side} ends up losing ${points(fact.points)}: ${fact.line.join(' ')}.`
    case 'takesHanging':
      return `${fact.move} takes the ${PIECES[fact.piece]} on ${fact.square}, which was there to be won.`
    case 'tactic':
      return `${fact.move} ${tacticText(fact.tactic)}.`
    case 'winsMaterial':
      return `${fact.move} wins ${points(fact.points)} in the expected line: ${fact.line.join(' ')}.`
    case 'castles':
      return `${fact.move} castles, moving the king to safety.`
    case 'develops':
      return `${fact.move} develops a ${PIECES[fact.piece]}.`
    case 'losesCastling':
      return `${fact.move} gives up the right to castle.`
    case 'weakensShield':
      return `${fact.move} loosens the pawns in front of the king.`
    case 'center':
      return `${fact.move} increases control of the center.`
  }
}

function objectiveText(objective: Objective, mover: Color): string {
  const side = COLORS[mover]
  const enemy = COLORS[other(mover)]
  switch (objective.kind) {
    case 'rescue':
      return `Deal with the threat to ${side}'s ${at(objective.piece)}.`
    case 'target':
      return `Go after ${enemy}'s ${at(objective.piece)}, which can be won as things stand.`
    case 'develop': {
      const waiting = list(objective.pieces.map(at))
      return `Develop the ${waiting}${objective.castle ? ', and castle' : ''}.`
    }
    case 'castle':
      return 'Castle to make the king safe.'
    case 'endgame':
      return objective.passed.length
        ? `Endgame: advance the passed ${objective.passed.length > 1 ? 'pawns' : 'pawn'} on ${list(objective.passed)} and bring up the king.`
        : 'Endgame: activate the king.'
    case 'none':
      return 'No specific objective detected from the board.'
  }
}

function summaryText({ quality, played, best }: MoveFacts): string {
  if (quality === 'best') return `${played} is the engine's choice.`
  const preferred = best && best !== played ? ` The engine preferred ${best}.` : ''
  if (quality === 'good') return `${played} is a sound move.${preferred && `${preferred} The difference is small.`}`
  const article = quality === 'inaccuracy' ? 'an' : 'a'
  return `${played} is ${article} ${quality}.${preferred}`
}

/** Turns detected facts into plain sentences. Nothing is added that was not detected. */
export function explain(facts: MoveFacts): Explanation {
  const { mover, quality } = facts
  const weak = quality !== 'best' && quality !== 'good'
  const reasons = [...facts.problems, ...facts.missed, ...facts.did].map((f) => factText(f, mover))
  if (weak && !reasons.length) reasons.push(NO_REASON)
  return {
    summary: summaryText(facts),
    reasons,
    notes: facts.differences.map((f) => factText(f, mover)),
    objective: facts.objective && objectiveText(facts.objective, mover),
  }
}
