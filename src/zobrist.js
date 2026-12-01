// Zobrist hashing: a position is identified by XORing a random number per
// (piece, square) plus the side to move, castling rights and en passant file.

import { WHITE, BLACK } from './board.js';

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s;
  };
}

const next = rng(0x9e3779b9);
const PIECE = [];
for (let p = 0; p < 16; p++) {
  PIECE[p] = [];
  for (let s = 0; s < 128; s++) PIECE[p][s] = next() | 0;
}
const CASTLE = new Int32Array(16);
for (let i = 0; i < 16; i++) CASTLE[i] = next() | 0;
const EP = new Int32Array(128);
for (let i = 0; i < 128; i++) EP[i] = next() | 0;
const TURN = next() | 0;

export function hashOf(position) {
  let h = 0;
  for (let s = 0; s < 128; s++) {
    const piece = position.board[s];
    if (piece) h ^= PIECE[piece][s];
  }
  h ^= CASTLE[position.castling & 15];
  if (position.ep >= 0) h ^= EP[position.ep];
  if (position.turn === BLACK) h ^= TURN;
  return h >>> 0;
}

export { WHITE };
