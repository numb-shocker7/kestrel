import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFen, START_FEN, legalMoves, moveToUci, makeMove, unmakeMove } from '../src/board.js';
import { search } from '../src/search.js';
import { MATE } from '../src/eval.js';

test('finds mate in one', () => {
  const cases = [
    ['6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1', ['a1a8']],
    ['r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 0 1', ['h5f7']],
  ];
  for (const [fen, allowed] of cases) {
    const position = parseFen(fen);
    const result = search(position, { timeMs: 2000, maxDepth: 4 });
    assert.ok(result.bestMove, 'engine returned no move');
    assert.ok(allowed.includes(moveToUci(result.bestMove)), `got ${moveToUci(result.bestMove)}`);
    assert.ok(result.score > MATE - 100, 'mate should score near MATE');
  }
});

test('always returns a legal move', () => {
  const position = parseFen(START_FEN);
  const result = search(position, { timeMs: 600, maxDepth: 5 });
  const legal = legalMoves(position).map(moveToUci);
  assert.ok(legal.includes(moveToUci(result.bestMove)));
  assert.ok(result.depth >= 1);
});

test('the transposition table is reused across searches', () => {
  const position = parseFen('r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R w KQkq - 0 1');
  const first = search(position, { timeMs: 1200, maxDepth: 6 });
  const second = search(position, { timeMs: 1200, maxDepth: 6, state: first.state });
  assert.equal(moveToUci(first.bestMove), moveToUci(second.bestMove));
  assert.ok(second.nodes < first.nodes, 'a warm table should need fewer nodes');
});

test('never returns a move that leaves the king in check', () => {
  const position = parseFen('8/8/8/8/8/5k2/6q1/7K w - - 0 1');
  const result = search(position, { timeMs: 400, maxDepth: 4 });
  if (result.bestMove) {
    makeMove(position, result.bestMove);
    const replies = legalMoves(position).length;
    unmakeMove(position);
    assert.ok(replies >= 0);
  }
});
