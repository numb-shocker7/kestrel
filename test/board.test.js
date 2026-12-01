import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseFen, toFen, START_FEN, perft, legalMoves, makeMove, unmakeMove, moveFromUci,
  moveToUci, toAlgebraic, fromAlgebraic, isAttacked, inCheck,
} from '../src/board.js';

test('fen round trips', () => {
  assert.equal(toFen(parseFen(START_FEN)), START_FEN);
  const fen = 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1';
  assert.equal(toFen(parseFen(fen)), fen);
});

test('algebraic conversion', () => {
  assert.equal(toAlgebraic(fromAlgebraic('e4')), 'e4');
  assert.equal(fromAlgebraic('a1'), 0);
  assert.equal(fromAlgebraic('h8'), 119);
});

test('perft matches the published node counts', () => {
  const cases = [
    [START_FEN, [20, 400, 8902, 197281]],
    ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039, 97862]],
    ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812, 43238]],
    ['r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1', [26, 568, 13744]],
    ['r2q1rk1/pP1p2pp/Q4n2/bbp1p3/Np6/1B3NBn/pPPP1PPP/R3K2R b KQ - 0 1', [6, 264, 9467]],
  ];
  for (const [fen, expected] of cases) {
    const position = parseFen(fen);
    expected.forEach((nodes, i) => {
      assert.equal(perft(position, i + 1), nodes, `${fen} depth ${i + 1}`);
    });
    assert.equal(toFen(position), fen, 'perft must leave the position untouched');
  }
});

test('make and unmake restore the position exactly', () => {
  const fen = 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1';
  const position = parseFen(fen);
  for (const move of legalMoves(position)) {
    makeMove(position, move);
    unmakeMove(position);
    assert.equal(toFen(position), fen, `corrupted by ${moveToUci(move)}`);
  }
});

test('en passant removes the right pawn', () => {
  const position = parseFen('4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1');
  const move = moveFromUci(position, 'e5d6');
  assert.ok(move);
  assert.equal(move.flags, 'ep');
  makeMove(position, move);
  assert.equal(position.board[fromAlgebraic('d5')], 0, 'captured pawn should be gone');
  assert.equal(position.board[fromAlgebraic('d6')], 1, 'white pawn should be on d6');
  unmakeMove(position);
  assert.equal(position.board[fromAlgebraic('d5')], 9);
});

test('promotion offers four pieces and unmake restores the pawn', () => {
  const position = parseFen('8/4P3/8/8/8/8/8/k6K w - - 0 1');
  const promos = legalMoves(position).filter((m) => m.from === fromAlgebraic('e7'));
  assert.equal(promos.length, 4);
  const queen = promos.find((m) => m.promotion === 5);
  makeMove(position, queen);
  assert.equal(position.board[fromAlgebraic('e8')], 1 | 5);
  unmakeMove(position);
  assert.equal(position.board[fromAlgebraic('e7')], 1);
  assert.equal(position.board[fromAlgebraic('e8')], 0);
});

test('capturing a rook clears that side of the castling rights', () => {
  const position = parseFen('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  makeMove(position, moveFromUci(position, 'a1a8'));
  assert.equal(position.castling & 8, 0, 'black queenside right should be gone');
  assert.equal(position.castling & 2, 0, 'white queenside right should be gone');
});

test('check detection', () => {
  const position = parseFen('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3');
  assert.ok(inCheck(position));
  assert.equal(legalMoves(position).length, 0, 'fool\'s mate has no legal moves');
  assert.ok(isAttacked(position, fromAlgebraic('e1'), 8));
});
