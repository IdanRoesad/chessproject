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
| 3 | Fact detection and template explanations (unit tests), shown in replay | Done |
| 4 | Node server, Gemini, "Ask AI", auto-explain, caching, guide toggle | Done, awaiting user check |
| 5 | Engine vs engine with play, pause, step and explanations | Done, awaiting user check |
| 6 | Habit analyzer, per game and across games | Done, awaiting user check |

Decisions:
- Separate Stockfish workers for the opponent (weakened) and for analysis (full strength).
- Grade moves by drop in winning chances: Best, Good, Inaccuracy, Mistake, Blunder.
- Saved games go in IndexedDB.
- Habit analyzer: code counts patterns; AI only summarizes them with example moves.
- `git init` done, `.env` ignored. Commit only when the user asks.

## Notes after plain language (extra request, 2026-12-03)

- Setting `notation` in localStorage: plain (default) or chess (`useStyle`). It changes how moves, lines,
  quality labels and the evaluation are written. The simpler sentences apply in both.
- `src/explain/notation.ts` words every move. Sentences carry `⟦text¦squares¦san¦fen?⟧` tags: render them with
  `<Rich>`, and use `stripTags()` anywhere they leave the screen (AI requests do).
- `Board.tsx` wraps react-chessboard: edge labels, and the highlight from `ui/highlight.ts`.
- AI requests now carry `style`; the server refuses requests without it, so restart `npm run dev`.
- The running dev server twice served stale copies of edited files (probably OneDrive). Restart it if the
  screen disagrees with the code.
- Checked in the built-in browser: guide, comparison, tap highlight, notation switch, replay, Habits, one engine
  match move. Not checked: a real API key, Black's side on screen, a phone-width layout, touch on a real device.
- Not yet confirmed by the user.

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

## Notes after step 4

- `server/` runs directly under Node (type stripping), so imports there need `.ts` extensions and only
  erasable TypeScript syntax. No runtime dependencies.
- Only `POST /api/explain` exists; Vite proxies it. It rejects non-local Host/Origin. Step 6 needs its own
  route and prompt, and can reuse `configuredAi` and the cache.
- Gemini uses `generateContent` with `gemini-3.5-flash-lite`. Google's docs now lead with the newer
  Interactions API. Thinking level is only set for flash-lite models.
- **Not tested with a real API key**: only a fake `fetch` in tests and a stubbed reply in the browser.
- `ExplanationView` (template text plus Ask AI) is shared by replay and guide; step 5 can reuse it.
- Guide analysis is kept in memory only (`useGuide`), not written to the `analysis` store.

## Notes after step 5

- `advanceMatch()` in `src/game/match.ts` plays and analyzes one move; `useMatch` drives it with three workers
  (white, black, full-strength analyst). `pickMove()` in `levels.ts` reports how a move was picked.
- Matches are kept in memory only, on purpose: step 6 must only count the user's own games.
- New `Fact` kinds `rescues`, `recaptures`, `check`, `checkmates` also appear in replay and guide.
- The AI request does not say how a move was picked, so an AI rewording of a random move may read as intentional.
- Checked in the browser: step, play, pause, viewing an earlier move, tab switch, a game to checkmate.
  Not checked: draws, auto-explain during a match, Ask AI with a real key.

## Notes after step 6

- `src/habits/habits.ts`: `scanGame()` counts patterns in the user's moves, `habitReport()` combines games.
  `request.ts` builds what `POST /api/habits` receives. Nothing new is stored; facts are recomputed
  and cached in memory (`useHabits`).
- `analyzeGame()` in `src/analysis/` is shared by the review and the Habits screen.
- Checked in the built-in browser with three short made-up games (removed afterwards): analyze, stop, resume,
  example links, per-game card. The AI summary only with a stubbed reply and the server test's fake provider.
- Not checked: a real API key, a large number of games or long games (scan time on the main thread), games
  past move 15.
- All six build steps are done. The user has not yet confirmed steps 4 to 6.

## Notes after undo (extra request, 2026-12-03)

- `src/game/takeback.ts`: pure undo, redo and first-try logic. `SavedGame.takebacks` keeps each line as it
  stood before a take-back; redo history is in memory only.
- `saveGame()` trims stored analysis when moves leave a game and keeps those positions in `Analysis.tries`
  (`src/analysis/stored.ts`). `analyzeGame()` also analyzes what first tries need.
- A game undone to the start stays saved (0 moves) so its take-backs are not lost.
- Undo also reverses a resignation (not asked for either way).
- Guide and match evaluations are cached by position, so a revisited move produces the same AI request.
- A server started before this change needs a restart for the habit summary to mention first tries.
- Checked in the built-in browser: undo while thinking, redo, checkmate undo, black-side limit, replay keys,
  habit views, analysis trimming, match back/forward and resume. Not checked: draws, a real API key.

## Notes after "Why this move?" (extra request, 2026-12-03)

- `src/facts/compare.ts`: `compareMoves()` returns structured differences; `src/explain/compareText.ts` words
  them. `src/ui/WhyThisMove.tsx` runs the one extra search (position after the engine's move) in its own worker.
- Objectives moved to `src/facts/objective.ts` and now use the expected reply. Shared wording helpers are in
  `src/explain/words.ts`.
- New `POST /api/compare`. A server started before this change answers it "Not found." until restarted.
- Thresholds (minor preference under 5 points, at most 8 half-moves and 5 differences) are constants at the top
  of `compare.ts`. The difference weights are judgement calls, tried on only a few positions.
- Not detected: discovered attacks, backward pawns, outposts, open files, long-term plans.
- Habits still use the older `differences` in `moveFacts`, not this comparison.
- Checked in the built-in browser: replay, guide and engine vs engine, line stepping, return to game. Not checked:
  Ask AI with a real key, a comparison as Black against the live engine, narrow window layout.
- Not yet confirmed by the user.

## Notes after the "Why this move?" fix (2026-12-03)

- `src/facts/settle.ts` decides how far each line is followed (replaces the fixed 8) and what becomes of a
  threatened piece; `src/analysis/extend.ts` searches further when a line stops too soon.
- `compareMoves()` now returns `reason`, `downside`, `returns`, `key` and `differences` (More details).
- Test case: the user's saved game, move 12, Re1 (tried and taken back) vs b3, in `compare.test.ts`.
- Engine lines differ between runs. In the browser the b3 line was still not calm at 24 half-moves and the screen
  says so; under Node it settled at 16. Main reason, threats and downside read the same in both.
- The compare request has new fields, so restart `npm run dev` before using Ask AI on a comparison.
- The user's games are in Chrome under `127.0.0.1:5173`, which is separate storage from `localhost:5173`.
- Checked in the built-in browser: replay comparison of the move 12 case. Not checked: guide and engine vs engine
  with the new layout, "No clear reason found" on screen, Ask AI with a real key, narrow window.
- Not yet confirmed by the user.

## Notes after the beginner rewrite of "Why this move?" (2026-12-03)

- `explainComparison()` returns four short lines (`verdict`, `better`, `reason`, `tip`); the rest sits under
  "Show details". While open it replaces the rest of `ExplanationView`, and the board shows both arrows.
- No material claim unless both lines are settled. The "temporary"/"material" downsides and `returns` are gone.
- "Deeper than this app can detect": no reason found, or the move played ends with more material.
- `isStillWinning()` (75%) softens the verdict, `QualityLine` and the summary sentence. Move list marks and
  habit counts still use the plain grade.
- Tests for moves 12 and 25 use the game the user exported (1. e4 b6, against ~1200). The older Re1 vs b3
  case (a different game, 1. e4 c6) is kept. Claude in Chrome would not connect; they shared the PGN instead.
- After a check, pieces already attacked are no longer reported as newly threatened by the reply.
- The sections shown before the comparison is opened ("Why it matters", "What to do next") are unchanged.
- Checked in the built-in browser with a temporary copy of the move 12 game (removed): replay, and one engine
  match move. Not checked: guide, details line stepping, Ask AI with a real key, narrow window.
- The dev server served a stale `compare.ts` again; touching the files fixed it. Restart for the new AI prompt.

## Notes after saved habit analyses (extra request, 2026-12-20)

- Habit analyses are saved in IndexedDB `chess` (now version 2, new store `habitRuns`; games and analysis are
  untouched, so nothing was migrated). IndexedDB quota is large, so a local file or database was not needed.
- `src/habits/runs.ts`: `HabitRun` (date, covered games with a moves fingerprint, per-game scans, AI summary with
  `provider:model`), `coverage()` (new, changed, removed games) and `compareRuns()` (progress, per game or per move).
- `src/habits/runner.ts`: `runAnalysis()` does an `update` (only new or changed games, the rest reused) or `full`.
  Progress is saved as a draft (`id: 'draft'`) after every game; the latest result is only replaced when a run
  finishes. Cancel or failure keeps the previous result and leaves the draft to continue or discard.
- "Re-analyze everything" recounts every game from the stored Stockfish analysis, so it is quick; missing positions
  are still analyzed. The summary is asked for at the end of a run and may fail without losing the run.
- `src/habits/markdown.ts`: `habitMarkdown()` and `historyMarkdown()`; follows the notation setting.
- The server now answers `{ text, ai }` (`ai` is `provider:model`). Restart `npm run dev` so the saved provider
  and model are filled in; before that they are blank.
- Tests: `src/habits/runner.test.ts` (uses `fake-indexeddb`), `markdown.test.ts`.
- Checked in the built-in browser with three made-up games (removed): first analysis, reload (result shown without
  running), "1 new game", Update, download text. Not checked: Stop mid-run in the browser, Delete, a real API key.

## Notes after the analysis board (extra request, 2026-12-20)

- New nav tab "Analysis board" (`src/ui/AnalysisScreen.tsx`, kept mounted but hidden like Play). Two modes: set up a
  position (tray, click or drag, eraser, side to move, castling, en passant, FEN and PGN loading), then analyze it.
- `src/setup/position.ts`: pure logic. `parseFen`/`toFen`, `validate()` (plain-language problems: one king per side, kings
  not touching, no pawns on the first or last row, side not to move not in check, piece counts, castling and en passant
  that do not fit), `tidy()`, `toChess()`, `endOfGame()`, `parsePgn()`. `line.ts` holds back/forward over the moves tried.
- Castling follows the pieces until the user ticks a box by hand; rights the pieces do not allow are disabled and dropped.
- **Games from a custom position:** `replay(moves, start?)`, `SearchRequest.start` (sends `position fen ... moves ...`),
  `evaluatePosition`, `settleLine`, `moveFacts` and `compareMoves` take an optional start FEN, and `WhyProps` has `start`
  and `offset` (half-moves before the first move, for move numbers). Normal games leave it out and behave as before.
- `isOpening()` (`facts/positional.ts`) now also needs at least 24 pieces on the board, so "develop a piece" advice is not
  given in a hand-made endgame. This could also change advice in a real game after many early trades.
- Analysis: `analysis/board.ts` (3 lines, depth 18, full strength, own worker in `useBoardAnalysis`). The guide
  (`useBoardGuide`) explains the last move played on the board; with no move yet it explains the computer's own choice
  for the position (the "better move, reason, objective" for a static position). "Why this move?" and Ask AI are the
  existing components.
- Play on (`usePlayOn`): user vs engine, or engine vs engine (pause, one move). Kept in memory only and never written to
  `games`, so Habits cannot see it. Going back or forward pauses it.
- Saved positions: IndexedDB `chess` is now version 3 with a new store `positions` (games, analysis and habit runs are
  untouched). `listGames()` never returns them, so the habit analyzer cannot count them. Rename, open, delete in
  `SavedPositions.tsx`; a position stores its start FEN, the moves tried and how many were shown.
- Tests: `setup/position.test.ts` (validation, FEN round trip, castling, en passant, PGN), `line.test.ts`,
  `saved.test.ts` (storage separate from games, analysis from a custom start), plus a custom-start case in
  `uciEngine.test.ts`.
- Checked in the built-in browser: placing pieces, Analyze, evaluation and three lines, guide, "Why this move?", the
  computer's choice on a fresh position, play on as White against the engine, save, rename, reopen, delete, an illegal FEN,
  castling and en passant rights dropped on loading a FEN, a PGN ending in checkmate. Not checked: dragging pieces
  (in setup and off the board), engine vs engine, Black-first positions on screen, a phone-width layout, Ask AI with a
  real key. Not yet confirmed by the user.

## Notes after Game review (extra request, 2026-12-25)

- New nav tab "Game review" (`src/ui/ReviewScreen.tsx`, kept mounted so an analysis carries on). Plan approved by the user.
- `src/review/`: `settings.ts` (every label threshold, step-through labels, depths), `pgnImport.ts` (split a file, read each
  game, errors), `book.ts` (small hand-written opening list), `analyze.ts` (two best moves per position, extra search after
  a move that offers material), `sacrifice.ts`, `labels.ts` (labels, accuracy), `review.ts` (stored shape).
- Labels are not stored: they are worked out from stored evaluations, so editing `settings.ts` relabels old reviews.
  `gradeGame` (replay, habits, analysis board) takes its three weak-move thresholds from the same file.
- IndexedDB `chess` is now version 4 with a store `reviews`. A review ticked "Include in habits" also has its evaluations
  written to `analysis` under its id; `listHabitGames()` returns it as a game with `imported` set.
- Great and Brilliant rules are judgement calls, tested on hand-made positions only. Neither has appeared in a real game yet.
- Checked in the built-in browser with `test-games/vs-stockfish-1200.pgn` (depth 16, about 5 minutes for 49 half-moves):
  upload, cancel and continue, reload without re-analysis, mistake stepping, graph click, "Why this move?", "Play on from
  here", include in habits and opening a habit example. Not checked: a multi-game file or bad PGN on screen (unit tests
  only), "Open in analysis board" by itself, re-analysis at another depth, a Black-first position, narrow window, Ask AI
  on a review move. Not yet confirmed by the user.
