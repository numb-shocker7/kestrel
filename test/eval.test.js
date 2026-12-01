import test from 'node:test';
import assert from 'node:assert/strict';
import { parseFen, START_FEN, makeMove, moveFromUci, WHITE, BLACK } from '../src/board.js';
import { evaluate, MATE } from '../src/eval.js';

// Mirror a position: flip ranks and swap colours, keeping it a legal position.
function mirror(fen) {
  const [placement, turn, castling, ep] = fen.split(' ');
  const rows = placement.split('/').reverse().map((row) => {
    let out = '';
    for (const ch of row) {
      if (/\d/.test(ch)) out += ch;
      else out += ch === ch.toUpperCase() ? ch.toLowerCase() : ch.toUpperCase();
    }
    return out;
  });
  const flippedCastling = castling === '-' ? '-' : castling.split('').map((c) => (c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase())).join('');
  return [rows.join('/'), turn === 'w' ? 'b' : 'w', flippedCastling, ep === '-' ? '-' : ep, '0', '1'].join(' ');
}

test('evaluation is symmetric', () => {
  const positions = [
    START_FEN,
    'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1',
    '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1',
  ];
  for (const fen of positions) {
    const a = evaluate(parseFen(fen));
    const b = evaluate(parseFen(mirror(fen)));
    assert.equal(a, b, `asymmetry in ${fen}: ${a} vs ${b}`);
  }
});

test('material matters', () => {
  const even = evaluate(parseFen(START_FEN));
  const upQueen = evaluate(parseFen('rnb1kbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'));
  assert.ok(upQueen > even + 800, 'a free queen should be worth a lot');
});

test('mate scores are far outside normal evaluations', () => {
  assert.ok(MATE > 10000);
});
