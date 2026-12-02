# Chess

A personal chess app that runs locally. No accounts, database or deployment.

## Run it

Needs Node 22 or newer.

```powershell
npm install
```

```powershell
npm run dev
```

Then open http://127.0.0.1:5173. Stop the server with Ctrl+C.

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

- If a weak move has no detected cause, the app says **No clear reason detected**.
- Items under "Also different" are real contrasts with the engine's move, but not shown to be why it is better.
- Not detected: discovered attacks, back-rank weaknesses, trapped pieces, overloaded defenders, pawn structure
  and long-term plans.
- The objective is a simple rule of thumb from the board (threats first, then development, then endgame aims),
  not the engine's plan.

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
| `src/storage/` | IndexedDB |
| `src/ui/` | React screens and hooks |
| `scripts/copy-engine.mjs` | Copies Stockfish into `public/engine/` after `npm install` |

## License note

Stockfish (and the `stockfish` npm package) is GPL-3.0. That is fine for personal use; sharing the app would
bring GPL obligations.
