import type { CompareRequest, ExplainRequest, HabitRequest } from '../src/ai/types.ts'
import type { Prompt } from './providers/types.ts'

const STYLE_RULES = {
  plain: `
- Use everyday words. Write each move exactly as the report words it (for example "knight from g1 to f3"). Never use chess notation such as "Nf3" or "O-O".
- Avoid jargon. Say "your opponent may reply", not "expected line". If you use a word such as fork, pin or skewer, explain it in a few words.
- If you give several moves in a row, number them and say who makes each one.`,
  chess: `
- Write moves in standard chess notation, exactly as the report writes them.`,
}

const SYSTEM = `You are a chess coach rewording a report about one move.
The report was produced by the Stockfish engine and by code that checks the board. You do not see the board.
Rules:
- Use only what the report says. Do not add moves, squares, threats, plans, evaluations or opening names of your own.
- Do not agree or disagree with the engine's verdict.
- "alsoDifferent" lists contrasts that were detected but are not shown to be why the other move is better. Never present them as the cause.
- If the report says no clear reason was detected, say so plainly and do not suggest one.
- You may explain in general terms what a named idea (such as a fork, a pin or development) means.
- Address the player as "you" if "madeByUser" is true; otherwise speak about the side by color.
- Keep it short: what happened, why it matters, what to do next.
- Answer in plain text, no headings, at most 70 words.`

const COMPARE_SYSTEM = `You are a chess coach explaining how two moves differ, from a report.
The report was produced by the Stockfish engine and by code that checks the board. You do not see the board.
Rules:
- Explain "mainReason" first, then only what supports it from "detectedDifferences". Do not add differences, moves, squares, threats, plans, evaluations or opening names of your own.
- The two lines are the engine's expectation, not certainty. Quote moves only from the lines given.
- "mainReason" was found by code and may be incomplete. The other differences are not proven reasons. Do not present one of them as the cause.
- If "mainReason" says the reason is deeper than the app can detect, say that first. You may then walk through what happens in the two lines, without claiming why one move is better.
- If "verdict" says the move was fine or good, or that the side is still winning, say so first and do not present the move played as a mistake.
- You may explain in general terms why a kind of difference (such as development or an isolated pawn) tends to matter.
- Address the player as "you" if "madeByUser" is true; otherwise speak about the side by color.
- Keep it short: what differs, why it matters, what to do next time.
- Answer in plain text, no headings, at most 100 words.`

const HABITS_SYSTEM = `You are a chess coach summarizing a report about the user's own play.
The report was counted by code from Stockfish's judgements. You do not see any board.
Rules:
- Use only what the report says. Do not add weaknesses, moves, squares, plans, causes or opening names of your own.
- Do not change, estimate or recompute any count.
- Cite an example move from the report for each pattern you mention. Mention at most three patterns, most important first.
- A pattern with "tentative": true is a difference from the engine's move that was not shown to be the cause. Say so, and never present it as the reason a move was bad.
- "unexplained" weak moves have no detected cause. Do not suggest one.
- If "scope" is "game", this is one game: describe what happened in it and do not call anything a habit.
- If "games" is under 5, say that this is too few games to be sure.
- You may suggest one simple thing to check before moving, only if it follows directly from a listed pattern.
- Keep it short: what happened, why it matters, what to do next.
- Address the player as "you". Answer in plain text, no headings, at most 120 words.`

export function buildHabitPrompt(request: HabitRequest): Prompt {
  const { scope, games, openingMoves, openingWeakMoves, laterMoves, laterWeakMoves, unexplained, patterns } = request
  const report = {
    scope,
    ...(request.firstTries && {
      movesCounted: 'The first move tried in each position. Some were taken back and are not in the game.',
    }),
    games,
    movesInTheOpening: openingMoves,
    weakMovesInTheOpening: openingWeakMoves,
    movesAfterTheOpening: laterMoves,
    weakMovesAfterTheOpening: laterWeakMoves,
    unexplained,
    patterns,
  }
  return { system: HABITS_SYSTEM + STYLE_RULES[request.style], text: `Summarize this report.\n${JSON.stringify(report, null, 2)}` }
}

export function buildPrompt(request: ExplainRequest): Prompt {
  const report = {
    moveNumber: request.moveNumber,
    move: request.played,
    side: request.side,
    madeByUser: request.mine,
    verdict: request.quality,
    summary: request.summary,
    detectedReasons: request.reasons,
    alsoDifferent: request.notes,
    objective: request.objective,
    whatTheEngineExpectedWithItsMove: request.bestLine.join(' '),
    whatMayHappenAfterTheMovePlayed: request.replyLine.join(' '),
  }
  return { system: SYSTEM + STYLE_RULES[request.style], text: `Explain this report.\n${JSON.stringify(report, null, 2)}` }
}

export function buildComparePrompt(request: CompareRequest): Prompt {
  const report = {
    moveNumber: request.moveNumber,
    side: request.side,
    madeByUser: request.mine,
    movePlayed: request.played,
    enginePreferred: request.best,
    lineAfterMovePlayed: request.playedLine.join(' '),
    lineAfterEngineMove: request.bestLine.join(' '),
    verdict: request.verdict,
    mainReason: request.reason,
    downsideOfEnginesMove: request.downside,
    detectedDifferences: request.differences,
  }
  return { system: COMPARE_SYSTEM + STYLE_RULES[request.style], text: `Explain this comparison.\n${JSON.stringify(report, null, 2)}` }
}
