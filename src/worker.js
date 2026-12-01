// Engine worker: one message in, one best move out, with progress info along
// the way so the UI can show depth and evaluation while it thinks.
import { parseFen, START_FEN, moveFromUci, moveToUci, makeMove } from './board.js';
import { search } from './search.js';

self.onmessage = (event) => {
  const { fen, moves = [], timeMs = 1200, maxDepth = 20 } = event.data;
  const position = parseFen(fen || START_FEN);
  for (const uci of moves) {
    const move = moveFromUci(position, uci);
    if (move) makeMove(position, move);
  }
  const result = search(position, {
    timeMs,
    maxDepth,
    onInfo: (info) => self.postMessage({ type: 'info', ...info }),
  });
  self.postMessage({
    type: 'bestmove',
    bestmove: result.bestMove ? moveToUci(result.bestMove) : null,
    score: result.score,
    depth: result.depth,
    nodes: result.nodes,
  });
};
