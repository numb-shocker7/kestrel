// A small UCI front end, so the engine can be plugged into any chess GUI.
import { parseFen, START_FEN, moveFromUci, moveToUci, makeMove } from './board.js';
import { search } from './search.js';

export function createEngine() {
  let position = parseFen(START_FEN);
  return {
    get position() { return position; },
    setPosition(fen, moves) {
      position = parseFen(fen);
      for (const uci of moves) {
        const move = moveFromUci(position, uci);
        if (!move) throw new Error('illegal move in position: ' + uci);
        makeMove(position, move);
      }
    },
    search(options) { return search(position, options); },
  };
}

// Feed lines in, get lines out. Kept transport-agnostic so it runs on stdin in
// Node and inside a worker in the browser.
export function handleCommand(engine, line, write) {
  const parts = line.trim().split(/\s+/);
  const command = parts[0];

  switch (command) {
    case 'uci':
      write('id name Kestrel 1.0');
      write('id author Omer Almasharraf');
      write('option name Depth type spin default 6 min 1 max 20');
      write('uciok');
      return;
    case 'isready':
      write('readyok');
      return;
    case 'ucinewgame':
      engine.setPosition(START_FEN, []);
      return;
    case 'position': {
      let fen = START_FEN;
      let moves = [];
      const movesAt = parts.indexOf('moves');
      if (parts[1] === 'startpos') {
        fen = START_FEN;
      } else if (parts[1] === 'fen') {
        const end = movesAt === -1 ? parts.length : movesAt;
        fen = parts.slice(2, end).join(' ');
      }
      if (movesAt !== -1) moves = parts.slice(movesAt + 1);
      engine.setPosition(fen, moves);
      return;
    }
    case 'go': {
      let timeMs = 1000;
      let maxDepth = 6;
      for (let i = 1; i < parts.length; i++) {
        if (parts[i] === 'movetime') timeMs = Number(parts[i + 1]);
        if (parts[i] === 'depth') maxDepth = Number(parts[i + 1]);
        if (parts[i] === 'wtime' || parts[i] === 'btime') {
          timeMs = Math.max(100, Math.min(timeMs, Number(parts[i + 1]) / 30));
        }
      }
      const result = engine.search({
        timeMs,
        maxDepth,
        onInfo: (info) => write(`info depth ${info.depth} score cp ${info.score} nodes ${info.nodes} pv ${info.pv.join(' ')}`),
      });
      write(`bestmove ${result.bestMove ? moveToUci(result.bestMove) : '0000'}`);
      return;
    }
    case 'quit':
      write('__quit__');
      return;
    default:
      if (command) write(`info string unknown command ${command}`);
  }
}
