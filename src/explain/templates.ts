import { other } from '../facts/board'
import type { Fact, MoveFacts, Objective } from '../facts/moveFacts'
import {
  capital,
  fenAfter,
  nameOf,
  ownerOf,
  PLAIN,
  sayMove,
  steps,
  stepsText,
  verbFor,
  type Step,
  type Style,
  type Voice,
} from './notation'
import { at, list, PIECES, tacticText } from './words'

export interface Reason {
  text: string
  /** Moves that go with the sentence, in order. */
  steps?: Step[]
}

export interface Explanation {
  /** What happened. */
  summary: string
  /** Why it matters, one sentence each. Empty when there is nothing to report. */
  reasons: Reason[]
  /** Contrasts that were detected but are not shown to be the cause. */
  notes: string[]
  /** What to do next. */
  objective: string | null
  /** What the computer would have expected had its move been played. */
  bestSteps: Step[]
  /** What may happen after the move played. */
  replySteps: Step[]
}

export const NO_REASON = 'No clear reason detected. The computer sees this only by looking many moves ahead.'

export const reasonText = (reason: Reason, style: Style) =>
  reason.steps ? `${reason.text} ${stepsText(reason.steps, style)}` : reason.text

const points = (n: number) => `${n} ${n === 1 ? 'point' : 'points'}`

function factText(fact: Fact, facts: MoveFacts, voice: Voice): Reason {
  const { mover, fen } = facts
  const enemy = other(mover)
  /** A move from the position before the move played. */
  const mine = (san: string) => sayMove(fen, san, voice, { capital: true })
  /** A reply to the move played. */
  const reply = (san: string) => sayMove(fenAfter(fen, facts.played), san, voice)
  const mayReply = (san: string) => `${capital(nameOf(enemy, voice))} may reply: ${reply(san)}.`

  switch (fact.kind) {
    case 'allowsMate':
      return {
        text: `This lets ${nameOf(enemy, voice)} force checkmate in ${fact.mateIn}.`,
        steps: steps(fenAfter(fen, facts.played), fact.line, voice),
      }
    case 'missedMate':
      return { text: `${mine(fact.move)} would have started a forced checkmate in ${fact.mateIn}.` }
    case 'leavesHanging':
      return {
        text: `The ${PIECES[fact.piece]} on ${fact.square} ${
          fact.defended ? 'is not protected well enough' : 'has nothing protecting it'
        }. ${mayReply(fact.reply)}`,
      }
    case 'allowsTactic':
      return { text: `${mayReply(fact.reply)} That ${tacticText(fact.tactic)}.` }
    case 'losesMaterial':
      return {
        text: `${capital(nameOf(mover, voice))} may end up ${points(fact.points)} of pieces down:`,
        steps: steps(fen, fact.line, voice),
      }
    case 'takesHanging':
      return { text: `${mine(fact.move)} wins the ${PIECES[fact.piece]} on ${fact.square}, which could be taken.` }
    case 'tactic':
      return { text: `${mine(fact.move)}: this ${tacticText(fact.tactic)}.` }
    case 'winsMaterial':
      return {
        text: `${mine(fact.move)} can win ${points(fact.points)} of pieces:`,
        steps: steps(fen, fact.line, voice),
      }
    case 'castles':
      return { text: `${mine(fact.move)}: this moves the king to safety.` }
    case 'develops':
      return { text: `${mine(fact.move)} brings a ${PIECES[fact.piece]} into play.` }
    case 'losesCastling':
      return { text: `${mine(fact.move)} means the king can no longer castle (its safety move).` }
    case 'weakensShield':
      return { text: `${mine(fact.move)} loosens the pawns that shelter the king.` }
    case 'center':
      return { text: `${mine(fact.move)} gains more control of the middle of the board.` }
    case 'rescues':
      return {
        text: fact.moved
          ? `${mine(fact.move)} moves the ${at(fact.piece)} out of danger.`
          : `${mine(fact.move)} deals with the threat to the ${at(fact.piece)}.`,
      }
    case 'recaptures':
      return { text: `${mine(fact.move)} takes back on ${fact.square}.` }
    case 'checkmates':
      return { text: `${mine(fact.move)} wins the game.` }
    case 'check':
      return { text: `${mine(fact.move)} attacks the king.` }
  }
}

/** The one most urgent aim, for the side that moved. */
function objectiveText(objective: Objective, facts: MoveFacts, voice: Voice): string {
  const { mover, fen } = facts
  const enemy = other(mover)
  // Advice is addressed to the user; for anyone else it says whose aim it is.
  const forUser = voice.viewer === undefined || voice.viewer === mover
  const aim = (text: string) => (forUser ? capital(text) : `${capital(nameOf(mover, voice))} should ${text}`)
  const said =
    'reply' in objective && objective.reply
      ? sayMove(fenAfter(fen, facts.played), objective.reply, voice)
      : null
  const expected = `${capital(nameOf(enemy, voice))} may reply: ${said}.`
  const afterReply = (text: string) => (said ? `${expected} ${text}` : text)
  /** General aims are only offered once the expected reply has been checked for threats. */
  const calm = (text: string) => afterReply(said ? `Nothing urgent there, so ${text}` : aim(text))

  switch (objective.kind) {
    case 'mate':
      return `${capital(nameOf(enemy, voice))} ${verbFor(enemy, voice, 'threaten')} checkmate in ${
        objective.mateIn
      }, starting with ${said}. ${aim('look for any way to stop it.')}`
    case 'rescue':
      return objective.takes
        ? `${expected} That wins the ${at(objective.piece)}. ${aim('get something back for it.')}`
        : afterReply(aim(`protect or move ${ownerOf(mover, voice)} ${at(objective.piece)}.`))
    case 'tactic':
      return `${expected} That ${tacticText(objective.tactic)}. ${aim('be ready for it.')}`
    case 'defend': {
      const { piece, attacks } = objective
      const answer = piece.type === 'p' ? 'protect it.' : 'move or protect it.'
      const danger = attacks ? `That attacks the ${at(piece)}.` : `Then the ${at(piece)} can be taken.`
      return `${expected} ${danger} ${aim(answer)}`
    }
    case 'recapture':
      return `${expected} That captures on ${objective.square}. ${aim('take back.')}`
    case 'target':
      return afterReply(
        aim(`go after ${ownerOf(enemy, voice)} ${at(objective.piece)}, which can be won.`),
      )
    case 'develop':
      return calm(`bring out the ${at(objective.piece)}.`)
    case 'castle':
      return calm('castle (a king move to safety) soon.')
    case 'endgame':
      return calm(
        objective.passed.length
          ? `push the ${objective.passed.length > 1 ? 'pawns' : 'pawn'} on ${list(
              objective.passed,
            )} that no enemy pawn can stop, and bring up the king.`
          : 'use the king actively, as few pieces are left.',
      )
    case 'none':
      return 'No specific aim detected from the board.'
  }
}

function summaryText({ quality, played, best, fen, mover, stillWinning }: MoveFacts, voice: Voice): string {
  const move = sayMove(fen, played, voice, { capital: true })
  if (quality === 'best') return `${move} was the best move.`
  const preferred =
    best && best !== played ? ` The computer preferred: ${sayMove(fen, best, voice, { capital: true })}.` : ''
  if (quality === 'good') return `${move} was a good move.${preferred && `${preferred} The difference is small.`}`
  if (stillWinning) {
    const are = mover === voice.viewer ? 'are' : 'is'
    return `${capital(nameOf(mover, voice))} ${are} still clearly winning. ${move} was good, but there was better.${preferred}`
  }
  const verdict = {
    inaccuracy: voice.style === 'plain' ? 'a small mistake' : 'an inaccuracy',
    mistake: 'a mistake',
    blunder: voice.style === 'plain' ? 'a big mistake' : 'a blunder',
  }[quality]
  return `${move} was ${verdict}.${preferred}`
}

/** A reply already given in one reason is not spelled out again in the next. */
function withoutRepeats(reasons: Reason[]): Reason[] {
  const said = new Set<string>()
  return reasons.map((reason) => {
    const reply = /[^.]* may reply: ⟦[^⟧]*⟧\./.exec(reason.text)?.[0]
    if (!reply) return reason
    if (!said.has(reply.trim())) {
      said.add(reply.trim())
      return reason
    }
    return { ...reason, text: reason.text.replace(reply, '').trim().replace(/^That /, 'That reply also ') }
  })
}

/** The aim, kept short when the reasons have already described the reply it is about. */
function nextText(objective: Objective, facts: MoveFacts, voice: Voice): string {
  const told =
    objective.kind === 'tactic' &&
    facts.problems.some((f) => f.kind === 'allowsTactic' && f.reply === objective.reply)
  if (!told || (voice.viewer !== undefined && voice.viewer !== facts.mover)) {
    return objectiveText(objective, facts, voice)
  }
  const reply = sayMove(fenAfter(facts.fen, facts.played), objective.reply, voice)
  return `Be ready for this reply: ${reply}.`
}

/** Turns detected facts into plain sentences. Nothing is added that was not detected. */
export function explain(facts: MoveFacts, voice: Voice = PLAIN): Explanation {
  const { quality, fen } = facts
  const weak = quality !== 'best' && quality !== 'good'
  const reasons = [...facts.problems, ...facts.missed, ...facts.did].map((f) => factText(f, facts, voice))
  if (weak && !reasons.length) reasons.push({ text: NO_REASON })
  return {
    summary: summaryText(facts, voice),
    reasons: withoutRepeats(reasons),
    notes: facts.differences.map((f) => factText(f, facts, voice).text),
    objective: facts.objective && nextText(facts.objective, facts, voice),
    bestSteps: steps(fen, facts.bestLine, voice),
    replySteps: weak ? steps(fenAfter(fen, facts.played), facts.replyLine, voice) : [],
  }
}
