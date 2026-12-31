import type { Color, PieceSymbol } from 'chess.js'
import { isStillWinning, type Quality } from '../analysis/grade'
import { other, VALUE, type Placed } from '../facts/board'
import { favorsBest, type CastleState, type Comparison, type Difference, type Side, type ThreatDifference } from '../facts/compare'
import type { Imbalance } from '../facts/settle'
import { capital, fenAfter, nameOf, ownerOf, PLAIN, qualityName, sayMove, verbFor, type Voice } from './notation'
import { at, list, PIECES, tacticText } from './words'

/** The first four are what is shown at once, one short line each. The rest are details. */
export interface ComparisonText {
  verdict: string
  /** The move the computer preferred. It is the only place a compared move is named. */
  better: string
  /** The one main reason, or that there is none to give. */
  reason: string
  tip: string
  /** The move did score lower, but nothing detected says why. */
  unsure: boolean
  chances: string
  /** A weakness the computer's choice accepts. */
  downside: string | null
  /** Differences that help explain the result. */
  key: string[]
  /** Other differences that speak for the computer's choice. */
  details: string[]
  /** How far the two lines were followed. */
  scope: string
}

export const DEEPER = 'The reason is deeper than this app can detect.'

const CASTLING: Record<CastleState, string> = {
  castled: 'the king has castled',
  can: 'the king has not castled yet but still can',
  lost: 'the king can no longer castle',
  unable: 'castling is not possible',
}

const WEAKNESS = {
  doubled: 'doubled pawns (two in one column)',
  isolated: 'isolated pawns (no pawn beside them)',
  passed: 'passed pawns (no enemy pawn can stop them)',
}

const NUMBERS = ['two', 'three', 'four', 'five', 'six', 'seven', 'eight']

/** "one pawn", "a knight and two pawns". */
function counted(types: PieceSymbol[]): string {
  return list(
    [...new Set(types)].map((type) => {
      const count = types.filter((t) => t === type).length
      if (count > 1) return `${NUMBERS[count - 2] ?? count} ${PIECES[type]}s`
      return `${type === 'p' ? 'one' : 'a'} ${PIECES[type]}`
    }),
  )
}

/** `quality` is the grade shown for the move, so that the verdict uses the same label. */
export function explainComparison(comparison: Comparison, voice: Voice = PLAIN, quality?: Quality): ComparisonText {
  const { fen, mover, chances, minor, better, reason, settled } = comparison
  const enemy = other(mover)
  /** Whether the reader made the move being compared. */
  const own = voice.viewer === mover
  const names = {
    mine: own ? 'your move' : 'the move played',
    best: better ? 'the better move' : "the computer's choice",
  }
  /** The move at `ply` of a line. */
  const moveAt = (side: Side, ply: number, atStart = false) => {
    const sans = comparison[side].san
    return sayMove(fenAfter(fen, ...sans.slice(0, ply)), sans[ply], voice, { short: true, capital: atStart })
  }

  const who = (color: Color) => nameOf(color, voice)
  const owner = (color: Color) => ownerOf(color, voice)
  const verb = (color: Color, base: string) => `${who(color)} ${verbFor(color, voice, base)}`
  const are = (color: Color) => `${who(color)} ${color === voice.viewer ? 'are' : 'is'}`
  const owned = (color: Color, pieces: Placed[]) => `${owner(color)} ${list(pieces.map(at))}`
  const pieceList = (pieces: Placed[]) => (pieces.length ? list(pieces.map(at)) : 'none')
  const squares = (found: string[]) => (found.length ? list(found) : 'none')
  /** One measure, told for the computer's choice and then for the other move. */
  const both = (title: string, best: string, mine: string) =>
    `${title}. ${capital(names.best)}: ${best}. ${capital(names.mine)}: ${mine}.`

  /** Who is ahead in material, in words. */
  const standing = ({ mine, theirs }: Imbalance) => {
    const worth = (types: PieceSymbol[]) => types.reduce((sum, type) => sum + VALUE[type], 0)
    const gap = worth(mine) - worth(theirs)
    if (!mine.length && !theirs.length) return 'material is even'
    if (!theirs.length) return `${are(mover)} ${counted(mine)} up`
    if (!mine.length) return `${are(mover)} ${counted(theirs)} down`
    if (gap > 0) return `${are(mover)} ${counted(mine)} up for ${counted(theirs)}`
    if (gap < 0) return `${are(mover)} ${counted(theirs)} down for ${counted(mine)}`
    return `material is even (${verb(mover, 'have')} ${counted(mine)}, ${who(enemy)} ${verbFor(enemy, voice, 'have')} ${counted(theirs)})`
  }

  /** What happens after a threat. Material is only judged where the captures have ended. */
  const next = (d: ThreatDifference): string => {
    const { next: ply, taken, lost, forced } = d.outcome
    const victim = d.kind === 'threatens' ? enemy : mover
    if (ply === null) return 'The line stops here.'
    const answer = moveAt(d.line, ply, true)
    const result = !settled[d.line]
      ? ''
      : lost
        ? ` ${capital(verb(victim, 'lose'))} material.`
        : taken !== null || forced
          ? ' No material is lost.'
          : ''
    if (forced) return `It has no safe square. ${answer}.${result}`
    if (taken !== null) {
      return taken === ply
        ? `${answer}.${result}`
        : `${answer}. Later, ${moveAt(d.line, taken)}.${result}`
    }
    const answers = (ply % 2 === 0 ? mover : enemy) === victim
    return answers ? `${answer}. The ${PIECES[d.outcome.piece.type]} is safe.` : 'It is not taken.'
  }

  const text = (d: Difference): string => {
    switch (d.kind) {
      case 'mate': {
        const mate = (n: number | null) =>
          n === null
            ? 'no forced checkmate was found'
            : n > 0
              ? `${verb(mover, 'force')} checkmate in ${n}`
              : `${verb(enemy, 'force')} checkmate in ${-n}`
        return both('Checkmate', mate(d.best), mate(d.mine))
      }
      case 'material':
        return both('Material after the captures', standing(d.extra.best), standing(d.extra.mine))
      case 'exposed':
        return `${capital(names[d.line])} leaves ${owned(mover, d.pieces)} open. ${next(d)}`
      case 'threatened':
        return `After ${names[d.line]}: ${moveAt(d.line, 1)}. Then ${owned(mover, d.pieces)} ${
          d.pieces.length > 1 ? 'are' : 'is'
        } attacked. ${next(d)}`
      case 'replyTactic':
        return `After ${names[d.line]}: ${moveAt(d.line, 1)}. It ${tacticText(d.tactic)}. ${next(d)}`
      case 'threatens':
        return `${capital(names[d.line])} attacks ${owned(enemy, [d.piece])}. ${next(d)}`
      case 'loose': {
        const said = (found: Placed[]) =>
          found.length ? `${owned(d.owner, found)}` : 'none'
        return both('Poorly protected pieces later', said(d.best), said(d.mine))
      }
      case 'castling':
        return both(`${capital(owner(mover))} king`, CASTLING[d.best], CASTLING[d.mine])
      case 'kingPressure': {
        const near = (found: string[]) => (found.length ? list(found) : 'none')
        return both(`Attacked squares around ${owner(d.owner)} king`, near(d.best), near(d.mine))
      }
      case 'shield':
        return both(`Pawns sheltering ${owner(mover)} king`, squares(d.best), squares(d.mine))
      case 'development':
        return both(`${capital(owner(d.owner))} pieces still at home`, pieceList(d.best), pieceList(d.mine))
      case 'pawns':
        return both(`${capital(owner(d.owner))} ${WEAKNESS[d.weakness]}`, squares(d.best), squares(d.mine))
      case 'center': {
        const held = ({ on, attacks }: typeof d.best) => {
          const stands = on.length ? `${verb(mover, 'have')} ${list(on.map((p) => `a ${at(p)}`))}` : ''
          const hits = attacks.length
            ? `${stands ? `and ${verbFor(mover, voice, 'attack')}` : verb(mover, 'attack')} ${list(attacks)}`
            : ''
          return [stands, hits].filter(Boolean).join(' ') || 'nothing in the middle'
        }
        return both('Middle of the board', held(d.best), held(d.mine))
      }
      case 'activity': {
        const reach = ({ total }: typeof d.best) => `${total} squares`
        return both(`Room for ${owner(mover)} pieces`, reach(d.best), reach(d.mine))
      }
    }
  }

  /** Pieces the computer's choice ends with that the other line does not, and the reverse. */
  const swing = ({ mine, best }: { mine: Imbalance; best: Imbalance }) => {
    const net = ({ mine: ours, theirs }: Imbalance, type: PieceSymbol) =>
      ours.filter((t) => t === type).length - theirs.filter((t) => t === type).length
    const more: PieceSymbol[] = []
    const less: PieceSymbol[] = []
    for (const type of ['q', 'r', 'b', 'n', 'p'] as const) {
      const gap = net(best, type) - net(mine, type)
      for (let i = 0; i < Math.abs(gap); i++) (gap > 0 ? more : less).push(type)
    }
    return `${counted(more)}${less.length ? ` for ${counted(less)}` : ''}`
  }

  const moveSubject = capital(names.mine)

  /** The reason and the advice that goes with it, one short sentence each. */
  const why = (): [string, string] => {
    if (minor) return ['Nothing here is a real mistake.', 'Tip: either plan is worth learning.']
    if (!better) return ['A second look found nothing wrong.', 'Tip: either plan is worth learning.']
    if (!reason) return [DEEPER, 'Tip: play through both lines in the details.']
    switch (reason.kind) {
      case 'mate':
        return reason.mine !== null && reason.mine < 0
          ? [`${moveSubject} allows checkmate in ${-reason.mine}.`, 'Tip: check every enemy check before moving.']
          : [`The better move forces checkmate in ${reason.best}.`, 'Tip: look at every check you can give.']
      case 'material':
        return [
          reason.mine < 0 && reason.best >= 0
            ? `${moveSubject} loses ${swing(reason.extra)}.`
            : `The better move comes out ${swing(reason.extra)} ahead.`,
          'Tip: count all the captures before moving.',
        ]
      case 'allowed': {
        const { threat } = reason
        const { piece, forced, lost } = threat.outcome
        const target = capital(owned(mover, [piece]))
        const gone = lost && settled.mine
        if (forced) {
          return [`${target} gets trapped${gone ? ' and is lost' : ''}.`, 'Tip: leave your pieces a way back.']
        }
        if (threat.kind === 'replyTactic') {
          const { tactic } = threat
          if (tactic.type === 'fork') {
            return [`It lets ${who(enemy)} attack two pieces at once.`, 'Tip: watch for one move that hits two pieces.']
          }
          const front = owned(mover, [tactic.front])
          return [
            `It lets ${who(enemy)} ${tactic.type} ${front}.`,
            'Tip: avoid lining up your big pieces.',
          ]
        }
        return threat.kind === 'exposed'
          ? [`${target} can simply be taken.`, 'Tip: check that the new square is safe.']
          : [`${target} gets attacked and lost.`, 'Tip: ask what they can attack next.']
      }
      case 'missed': {
        const prize = `the ${at(reason.threat.piece)}`
        return [
          own ? `You missed a chance to win ${prize}.` : `It misses a chance to win ${prize}.`,
          'Tip: look for enemy pieces you can attack.',
        ]
      }
    }
  }

  const verdict = (): string => {
    if (minor) return 'Fine move. Both choices are about equal.'
    if (!better) return 'Fine move. It did just as well.'
    const gentle = 'Good, but there was better.'
    if (isStillWinning(chances.mine)) return `${capital(are(mover))} still clearly winning. ${gentle}`
    if (quality === 'good') return gentle
    const gap = chances.best - chances.mine
    const label = quality && quality !== 'best' ? quality : gap >= 15 ? 'blunder' : gap >= 10 ? 'mistake' : 'inaccuracy'
    return `${qualityName(label, voice.style)}.`
  }

  const downside = (): string | null => {
    const found = comparison.downside
    if (!found) return null
    const given =
      found.kind === 'pawns'
        ? `it leaves ${owner(mover)} ${list(found.squares.map((s) => `pawn on ${s}`))} ${
            found.weakness === 'doubled' ? 'doubled (two in one column)' : 'isolated (no pawn beside it)'
          }`
        : `${owner(mover)} king can no longer castle`
    return `Downside of ${names.best}: ${given}.`
  }

  const unsure = better && !reason
  const label = minor ? 'Also good' : better ? 'Better' : "Computer's choice"
  const best = sayMove(fen, comparison.best.san[0], voice, { short: true })
  const percent = (n: number) => `${Math.round(n)}%`
  const [main, tip] = why()

  return {
    verdict: verdict(),
    better: `${label}: ${best} (green arrow).`,
    reason: main,
    tip,
    unsure,
    chances: `${capital(owner(mover))} winning chances: ${names.best} ${percent(chances.best)}, ${names.mine} ${percent(chances.mine)}.`,
    downside: downside(),
    key: comparison.key.map(text),
    // Points in favor of the move played would only argue against the verdict.
    details: unsure ? [] : comparison.differences.filter((d) => favorsBest(d, mover)).map(text),
    scope:
      settled.mine && settled.best
        ? 'Both lines were followed until the captures ended.'
        : 'A line stops before the captures end. Material is not compared.',
  }
}
