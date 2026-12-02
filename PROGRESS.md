# Progress

Read this first in a new session.

## Brief from the user

Chess web app for personal use, running locally.

**Stack:** React + TypeScript + Vite; chess.js; react-chessboard; Stockfish WASM in a Web Worker; small local
Node server for AI calls with the API key in `.env` (never in frontend code); browser storage for saved games
plus PGN export. No accounts, database or deployment.

**Features:**
1. Me vs engine; I choose color and rating. Handle ratings below UCI_Elo's minimum another way, labeled approximate.
2. Guide toggle. Off: no explanations. On: after each of my moves, show whether there was a better move, why,
   and what objective to pursue.
3. Engine vs engine, separate rating per side; play, pause, step. Each move explains why that piece was chosen
   and the objective.
4. Post-game replay from first to last move, with move quality marked and guide explanations.
5. AI analyzer that finds my bad habits, per game and across saved games.

**Explanation rules:**
- The AI never chooses or evaluates moves. Stockfish does.
- Code detects facts (hanging pieces, forks, pins, skewers, king safety, development, center control, expected
  line). The AI only explains those.
- Judge "better move" with full-strength analysis, not the weakened opponent.
- If no clear reason is detected, say so. Do not invent one.
- Template explanations are the default and work without an API key.
- AI is used for the analyzer and an "Ask AI" button, with optional auto-explain. Cache responses.
- Provider is configurable. Start with Gemini; make it easy to add Claude, OpenAI and DeepSeek. Check current
  model names in official docs.

**How to work:** one step at a time; after each, test it, say how to run and check it, then stop. Keep README
and PROGRESS.md current. Keep the UI clean and simple.

## Approved plan

| Step | Build | Status |
| --- | --- | --- |
| 1 | Board, play vs engine, color and rating choice | Done |
| 2 | Move grading, saved games, PGN export, replay with quality marks | Done |
| 3 | Fact detection and template explanations (unit tests), shown in replay | Done, awaiting user check |
| 4 | Node server, Gemini, "Ask AI", auto-explain, caching, guide toggle | Not started |
| 5 | Engine vs engine with play, pause, step and explanations | Not started |
| 6 | Habit analyzer, per game and across games | Not started |

Decisions:
- Separate Stockfish workers for the opponent (weakened) and for analysis (full strength).
- Grade moves by drop in winning chances: Best, Good, Inaccuracy, Mistake, Blunder.
- Saved games go in IndexedDB.
- Habit analyzer: code counts patterns; AI only summarizes them with example moves.
- `git init` done, `.env` ignored. Commit only when the user asks.

## Notes after step 1

- Versions: React 19, Vite 8, TypeScript 7, Vitest 5, chess.js 1.4, react-chessboard 5 (single `options` prop),
  stockfish 19 (lite single-threaded build, no special headers needed).
- Stockfish reports `UCI_Elo` 1320 to 3190.
- `UciEngine.search()` queues searches and supports `AbortSignal`; reuse it for the analysis worker.
- Moves are stored as UCI strings; `replay()` in `src/game/rules.ts` rebuilds the position.
- Level ordering was checked with short headless matches; absolute ratings are uncalibrated.
- Not exercised by hand in the browser: promotion picker, game-over messages, resign.
- The folder is inside OneDrive, which also syncs `node_modules`.

## Notes after step 2

- `src/analysis/`: `evaluatePosition()` (depth 15, full strength) and `gradeMove()`. A `PositionEval` has
  `score` (side to move), `best` and `pv`; step 3 fact detection can use these.
- Analysis runs only on the review screen (`useAnalysis`), with its own worker. About 10 s for 33 half-moves.
- IndexedDB `chess`: `games` and `analysis` stores. Analysis is a per-position prefix, so it stays valid when a
  resumed game gets longer.
- `useEngineGame` lives in `App`; the play screen stays mounted (hidden) while other screens are shown.
- Guide mode will need analysis during live play: reuse `evaluatePosition` with a separate worker.
- Do not use `chess.pgn({ maxWidth })`: it can drop spaces after comments.
- Not exercised in the browser: promotion picker, black-side play against the live engine.

## Notes after step 3

- `moveFacts(moves, index, before, after, quality)` in `src/facts/moveFacts.ts` returns structured facts;
  `explain()` in `src/explain/templates.ts` words them. Step 4 should send these facts to the AI (never raw
  positions to judge), step 5 can reuse both, and step 6 can count `Fact.kind` across games.
- Facts are computed on demand in the replay, not stored. Slowest seen about 180 ms per move.
- Tactics are only detected for the piece that moved (no discovered attacks).
- To run the real engine under Node, copy the engine `.js` to a `.cjs` name (with the `.wasm` renamed to
  match) outside the project, which is an ES module package.
