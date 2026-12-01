# kestrel

A chess engine and board UI in plain JavaScript. It plays in the browser, and it
speaks UCI so you can drop it into any chess GUI.

![kestrel](docs/screenshot.png)

## What is inside

- **0x88 move generation.** Off-board detection is one mask (`sq & 0x88`), so the
  generator has no bounds checks. Castling, en passant and all four promotions
  are generated with their flags, and legality is decided by making the move and
  asking whether the mover's king is attacked.
- **Perft, not vibes.** The test suite reproduces the published node counts for
  the start position, Kiwipete, and three other standard positions, including the
  awkward promotion and castling cases.
- **Search.** Iterative deepening alpha-beta with a transposition table keyed by
  Zobrist hashes, check extensions, a quiescence search over captures and
  promotions, killer moves, and a history heuristic.
- **Evaluation.** Material, piece-square tables, bishop pair, rook on open and
  semi-open files, doubled and isolated pawns, passed pawns scaled by rank, and a
  king shield that fades out in the endgame.
- **UCI.** `node bin/kestrel.js` gives you `uci`, `position`, `go`, `isready`,
  `ucinewgame`, and a `bestmove` reply, so Arena, Cute Chess or any other GUI can
  play it.

## Run it

```bash
git clone <this repo>
cd kestrel
python3 -m http.server 8080     # open http://localhost:8080 for the board UI
npm test                        # 19 tests, including the full perft suite
node bin/kestrel.js             # UCI mode on stdin/stdout
```

## Architecture

```
src/board.js    0x88 board, FEN, make/unmake, move generation, perft
src/zobrist.js  hashing for the transposition table
src/eval.js     static evaluation
src/search.js   alpha-beta, TT, quiescence, ordering
src/notation.js SAN output with disambiguation and check marks
src/uci.js      UCI command handling
src/worker.js   engine worker for the browser
src/main.js     board UI, click to move, evaluation bar
bin/kestrel.js  UCI entry point
```

## Deep links

A position is shareable: `index.html?moves=e2e4,e7e5,g1f3` replays a line from the start, and `index.html?fen=<fen>` loads a position directly.

## Licence

MIT
