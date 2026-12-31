# Chess

A personal chess app that runs locally. No accounts, database or deployment.

## Run it

Needs Node 22.18 or newer.

```powershell
npm install
```

```powershell
npm run dev
```

Then open http://127.0.0.1:5173. This starts the web app and the local AI server (port 8787). Ctrl+C stops both.

## AI key (optional)

Only "Ask AI" and "Summarize with AI" need it. Copy the example file, put a Gemini key after `GEMINI_API_KEY=` (from
https://aistudio.google.com/apikey), then restart `npm run dev`.

```powershell
Copy-Item .env.example .env
```

The key is read only by the local server; `.env` is ignored by git. This folder is inside OneDrive, so
`.env` is also synced to your OneDrive.

## Check it

```powershell
npm test
```

```powershell
npm run build
```

`build` also type-checks the project.

## What works now

- Play against Stockfish as White, Black or a random color
- Engine rating from 400 to 3190
- Move by dragging or clicking, with a promotion picker
- Check, checkmate, stalemate and draw detection, and resigning
- Games are saved automatically after your first move; unfinished ones can be resumed
- Replay with full-strength analysis and a quality mark on every move
- PGN export, with comments on weak moves once the game has been analyzed
- A written explanation and an objective for every analyzed move in the replay, without any API key
- Guide toggle on the Play screen: the same feedback after each of your moves, during the game
- "Ask AI" under an explanation, with optional auto-explain
- Engine vs engine with a rating per side, play, pause, step, and an explanation of every move
- Habits: patterns in your own moves, per game and across saved games, with an optional AI summary
- Analysis board: set up any position, analyze it at full strength, play on from it, save it
- "Why this move?": your move and the engine's compared, with both expected lines to step through
- Undo and redo against the engine, and stepping back and forward in engine matches and replays

## Plain words or chess notation

**Moves written as**, at the top of every screen, switches between the two. Plain words is the default
("knight from g1 to f3", "castle on the king's side"), with lines as numbered steps saying who moves.
Chess notation writes "Nf3" and "O-O". Saved games and PGN export always use standard notation.

Point at a move in any text, or tap it, to see its two squares and an arrow on the board (tap again to clear).
On **Habits**, the board beside the list shows the position the move was played in.

Each explanation says what happened, why it matters and what to do next; the rest is under **More detail**.
AI answers are asked to follow the same setting.

## Undo and stepping back

The left and right arrow keys do the same as the back and forward buttons.

- **Play:** **Undo** takes back your last move and the engine's reply, as often as you like back to your first
  turn. It cancels a reply still being searched for, and also resumes a game that ended in checkmate, a draw or
  resignation. **Redo** works until you play a new move. Redo does not survive reloading the page.
- **Engine vs engine:** back and forward step through the moves and pause the match. **Play** and **Step** carry
  on from the latest position; **Resume from here** replaces the later moves after asking.
- **Replay:** view only. Home and End jump to the start and end.

What you take back is saved with the game, apart from its moves, so PGN export holds only the final moves.

## Saved games

Games live in this browser's storage (IndexedDB) for the address you use. A different browser, or
`localhost` instead of `127.0.0.1`, shows a different list. Clearing site data deletes them, so export
anything you want to keep.

## Move quality

Analysis starts when you open a game's review and continues where it left off next time. Every position is
searched to depth 15 at full strength, whatever the opponent's rating was. Scores are turned into winning
chances (the formula Lichess uses), and each move is labelled by how much it lowered the mover's chances:

| Mark | Label | Drop in winning chances |
| --- | --- | --- |
| ★ | Best | The engine's own choice, or delivers checkmate |
| ✓ | Good | Under 5 points |
| ?! | Inaccuracy | 5 to 10 points |
| ? | Mistake | 10 to 15 points |
| ?? | Blunder | 15 points or more |

A deeper search could judge a close move differently.

## Explanations

Stockfish judges the moves. Code in `src/facts/` checks the board and the engine's expected lines, and
`src/explain/templates.ts` turns what it finds into sentences. No AI is involved.

Detected: allowed and missed mates, pieces left to be taken, material won or lost along the expected line,
forks, pins and skewers by the piece that moved, development, castling, the pawns in front of a castled king,
center control, and passed pawns in endgames.
For sound moves also: threats met, recaptures, checks and checkmate.

- If a weak move has no detected cause, the app says **No clear reason detected**.
- Items under "Also different" are real contrasts with the engine's move, but not shown to be why it is better.
- Not detected: discovered attacks, back-rank weaknesses, trapped pieces, overloaded defenders, pawn structure
  and long-term plans.
- The objective is the one most urgent aim, checked in this order: a mate threat; a fork or skewer in the
  opponent's expected reply; a piece that can be won now; a piece that reply attacks or lets be taken; a piece you
  can win after it; and only then one general goal (castle, or develop one piece, or an endgame aim). The
  expected reply is Stockfish's, and a weaker opponent may well play something else.

## Why this move?

When the engine preferred another move, the button next to that sentence compares the two (replay, guide and
engine vs engine). The board shows the position before the move, with a red arrow for the move played and a green
one for the engine's.

Four short lines are shown:

1. **Verdict.** If the side is still clearly winning (75% or more), that is said first, with "Good, but there was
   better". Under 5 points apart it is "Fine move".
2. **Better move.**
3. **One main reason:** forced mate, material lost, a piece trapped or open to capture, or a chance missed.
4. **One tip** for next time.

If nothing detected explains the engine's preference, or the material at the end favors the move played, line 3
says the reason is deeper than the app can detect, no differences are listed, and **Ask AI** is offered.

Everything else is under **Show details** (closed at first): winning chances, a weakness the better move accepts,
what happens after each threat, other differences that favor the engine's move, and both lines to step through.

- Both positions are searched at full strength to depth 15, and each line is followed until its captures and
  checks are over (at most 24 half-moves). Material is compared only when both lines got that far, so a gain or
  loss from the middle of an exchange is never shown.
- The reason is what is visible on the board in the expected lines, not proof of why the engine prefers its move.

## Guide mode

With the guide on, a second full-strength Stockfish judges your last move while you play. It searches the same
way as the review, but a later review can still grade a close move differently.

## Engine vs engine

Choose a rating for each side, press **Set up match**, then **Play** or **Step**. Click any earlier move to pause
and read about it. Leaving the screen pauses the match.

Each move shows how the player picked it, the full-strength verdict, what code detected the move doing, and an
objective for the side that moved. Stockfish does not report why it chooses a move, so the app does not claim to
know: the reasons are what the move visibly does. Simulated players (below 1320) also report which of their
candidates they took, or that the move was random.

Engine matches are not saved, so they never count towards your own habits, and they are lost on a page reload.
Auto-explain waits until the match is paused or stepped.

## Ask AI

The browser sends the local server the explanation already on screen (verdict, detected reasons, objective and
engine lines), never the board. The AI is told to reword only that, but it can still get things wrong, so the
findings above its answer are the reference. The button is disabled when too little was detected, including
every weak move marked "No clear reason detected".

In a comparison, a separate **Ask AI** sends both lines, the verdict, the main reason (or that none was found)
and the detected differences, and the AI is told not to add causes of its own. It is never automatic.

Auto-explain asks for each move you stop on and uses your provider's quota. Answers are cached in
`.cache/ai.json`; delete the file to ask again.

The default model is `gemini-3.5-flash-lite` (checked against Google's docs on 2026-12-02). To change it, set
`AI_MODEL` in `.env`. To add a provider, write a file like `server/providers/gemini.ts`, list it in
`server/providers/index.ts`, and set `AI_PROVIDER`.

## Habits

**Habits** counts patterns in your own moves across saved games. Opening the screen shows the latest saved
analysis and never starts one. See **Saved analyses** below. The same counts for a single game are under the move list in its review, once analysis is
complete. Click an example to open that position.

- Counted from detected facts: allowed and missed mates, pieces left to be taken, walking into or missing forks,
  pins and skewers, pieces that could have been won, and longer sequences that lose or miss material.
- Marked "not shown to be the cause": delaying development or castling, loosening your king, and giving up the
  center, where the engine's move differed in that way.
- A pattern is recurring only if it shows up in two or more games; others are folded away.
- Weak moves with no detected cause are reported as a number, not guessed at.
- Under 5 games, a repeat can easily be chance, and the screen says so.
- Unfinished games count too. Engine matches never do.
- If you took moves back, you can switch between **Final moves** (what is left in the game) and **First tries**
  (the first move you tried in every position). The review of a game also lists what you took back.

**Summarize with AI** sends only these counts and example sentences (no board positions or dates), and only
recurring patterns when summarizing across games. Answers are cached like explanations.

### Saved analyses

- Every finished analysis is saved (in the browser, beside your games) with its date, the games it covered and the
  AI provider and model. Opening Habits shows the latest one.
- **N new games since this analysis** appears when games were added (or changed or deleted). **Update** analyzes only
  those and merges them in, reusing saved computer analysis and cached AI answers.
- **Re-analyze everything** (with a confirmation) recounts every game from the stored computer analysis and adds
  the result to the history. Older analyses are kept; **History** lets you view or delete them. Each one shows
  progress compared with the one before.
- Progress is saved game by game. **Stop and keep progress** or closing the app keeps finished games in an
  unfinished run you can continue or discard; the last saved result is not replaced until a run finishes.
- **Download .md** writes `habit-analysis-YYYY-MM-DD.md` (summary, habits with examples, what to practice,
  progress, games covered) in the current "Moves written as" setting. **Download all as .md** has the whole history.

## Analysis board

Open **Analysis board** to study any position.

- **Set up:** start from the standard position, an empty board or your current game. Click a piece in the tray, then
  click squares to place it (click again to remove), or use the eraser. Drag pieces to move them, or off the board to
  remove them. Clear board, Reset (back to where you started) and Flip board are there too. Choose who moves next,
  the castling rights (they follow the pieces until you tick a box yourself) and the en passant square.
- **Load:** paste a FEN, or a whole game as PGN and step to any move. Copy the FEN of the position at any time.
- **Checks:** before analysis the position must be possible: one king per side, kings not touching, no pawns on the first or
  last row, the side that is not to move not in check, and sensible piece counts. Problems are listed in plain words, and
  "Analyze this position" stays off until they are fixed.
- **Analyze:** make legal moves for both sides, go back and forward (arrow keys). The screen shows the engine's score,
  winning chances and its best three moves at full strength. The guide explains the last move (or, before any move, the
  computer's choice), with "Why this move?" and "Ask AI". Checkmate and stalemate are named.
- **Play on from here:** against the engine at a rating you pick, or engine against engine. These games are not saved
  with your games.
- **Save:** give a position a name and notes. Saved positions list, reopen, rename and delete from the same screen. They
  are stored in the same browser database as saved games, but apart from them, so Habits never counts them.

## Game review

The "Game review" tab reviews games from a PGN, from this app or elsewhere.

1. Paste the PGN or upload a `.pgn` file. With several games in one file, pick one from the list.
2. Say whether you played White, Black, or want both sides reviewed, then press "Review this game".
3. Wait for the analysis (a few minutes for a 25-move game at depth 16). Cancel keeps what is done.

Finished reviews are saved in the browser. To analyze again, choose another depth and press "Re-analyze".

Labels, by points of winning chance lost against the computer's move: Best (its move), Excellent (under 2), Good (under 5),
Inaccuracy (5 or more), Mistake (10), Blunder (15). Also Forced (only one legal move), Book (a small list of common
openings), Great (the only good move) and Brilliant (a sound sacrifice, meant to be rare). Great and Brilliant show the
tests they passed. Every threshold is in `src/review/settings.ts`; saved reviews are relabeled when you change it.

Accuracy is an estimate using Lichess's per-move curve, averaged. It will differ from other sites.

"Include in habits" adds the game to the Habits screen. It needs one side chosen and the normal starting position.

## About ratings

- **1320 to 3190:** Stockfish's own `UCI_Elo` limit, with 0.8 s per move.
- **400 to 1319 (marked approximate):** Stockfish has no setting this low. The app searches only 1 to 6 moves
  deep, picks among the top 8 candidates with a bias towards better ones, and sometimes plays a random legal
  move. See `src/engine/levels.ts`.

The approximate numbers have not been calibrated against real players. Even the 1320+ numbers are only a guide:
they will not match your rating on any particular chess site.

## Layout

| Path | Contents |
| --- | --- |
| `src/engine/` | Stockfish worker wrapper, UCI parsing, rating levels |
| `src/game/` | Rules helpers, saved-game format, PGN export |
| `src/analysis/` | Position evaluation and move grading |
| `src/facts/` | Fact detection |
| `src/explain/` | Template explanations |
| `src/habits/` | Pattern counting across games |
| `src/ai/` | What is sent to the AI, and the browser side of the request |
| `server/` | Local AI server, providers, cache |
| `src/setup/` | Analysis board positions: FEN, validation, saved format |
| `src/storage/` | IndexedDB |
| `src/ui/` | React screens and hooks |
| `scripts/dev.mjs` | Starts the web app and AI server together |
| `scripts/copy-engine.mjs` | Copies Stockfish into `public/engine/` after `npm install` |

## License note

Stockfish (and the `stockfish` npm package) is GPL-3.0. That is fine for personal use; sharing the app would
bring GPL obligations.
