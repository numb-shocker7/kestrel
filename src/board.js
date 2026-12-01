// 0x88 board representation with make/unmake and full legality checking.
//
// A square is an index 0..127 where (sq & 0x88) === 0 means "on the board".
// That makes off-board detection a single mask and keeps the move generator
// free of bounds checks.

export const EMPTY = 0;
export const PAWN = 1;
export const KNIGHT = 2;
export const BISHOP = 3;
export const ROOK = 4;
export const QUEEN = 5;
export const KING = 6;

export const WHITE = 0;
export const BLACK = 8;

export const typeOf = (piece) => piece & 7;
export const colorOf = (piece) => piece & 8;
export const other = (color) => color ^ 8;
export const sq = (file, rank) => rank * 16 + file;
export const fileOf = (s) => s & 15;
export const rankOf = (s) => s >> 4;
export const toAlgebraic = (s) => 'abcdefgh'[fileOf(s)] + (rankOf(s) + 1);
export const fromAlgebraic = (a) => sq('abcdefgh'.indexOf(a[0]), Number(a[1]) - 1);

const KNIGHT_OFFSETS = [33, 31, 18, 14, -33, -31, -18, -14];
const BISHOP_OFFSETS = [17, 15, -17, -15];
const ROOK_OFFSETS = [16, -16, 1, -1];
const KING_OFFSETS = [17, 16, 15, 1, -1, -15, -16, -17];

export const CASTLE_WK = 1;
export const CASTLE_WQ = 2;
export const CASTLE_BK = 4;
export const CASTLE_BQ = 8;

const PIECE_FROM_CHAR = {
  p: PAWN, n: KNIGHT, b: BISHOP, r: ROOK, q: QUEEN, k: KING,
};

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export function parseFen(fen) {
  const parts = fen.trim().split(/\s+/);
  const board = new Int8Array(128);
  let rank = 7;
  let file = 0;
  for (const ch of parts[0]) {
    if (ch === '/') { rank -= 1; file = 0; continue; }
    if (/\d/.test(ch)) { file += Number(ch); continue; }
    const color = ch === ch.toUpperCase() ? WHITE : BLACK;
    board[sq(file, rank)] = color | PIECE_FROM_CHAR[ch.toLowerCase()];
    file += 1;
  }
  const turn = parts[1] === 'b' ? BLACK : WHITE;
  let castling = 0;
  if (parts[2] !== '-') {
    if (parts[2].includes('K')) castling |= CASTLE_WK;
    if (parts[2].includes('Q')) castling |= CASTLE_WQ;
    if (parts[2].includes('k')) castling |= CASTLE_BK;
    if (parts[2].includes('q')) castling |= CASTLE_BQ;
  }
  const ep = parts[3] === '-' ? -1 : fromAlgebraic(parts[3]);
  const halfmove = Number(parts[4] ?? 0);
  const fullmove = Number(parts[5] ?? 1);

  const position = {
    board, turn, castling, ep, halfmove, fullmove,
    kings: { [WHITE]: -1, [BLACK]: -1 },
    history: [],
  };
  for (let s = 0; s < 128; s++) {
    if (board[s] && typeOf(board[s]) === KING) position.kings[colorOf(board[s])] = s;
  }
  return position;
}

export function toFen(position) {
  const rows = [];
  for (let rank = 7; rank >= 0; rank--) {
    let row = '';
    let empty = 0;
    for (let file = 0; file < 8; file++) {
      const piece = position.board[sq(file, rank)];
      if (!piece) { empty += 1; continue; }
      if (empty) { row += String(empty); empty = 0; }
      const letter = Object.keys(PIECE_FROM_CHAR).find((k) => PIECE_FROM_CHAR[k] === typeOf(piece));
      row += colorOf(piece) === WHITE ? letter.toUpperCase() : letter;
    }
    if (empty) row += String(empty);
    rows.push(row);
  }
  let castling = '';
  if (position.castling & CASTLE_WK) castling += 'K';
  if (position.castling & CASTLE_WQ) castling += 'Q';
  if (position.castling & CASTLE_BK) castling += 'k';
  if (position.castling & CASTLE_BQ) castling += 'q';
  return [
    rows.join('/'),
    position.turn === WHITE ? 'w' : 'b',
    castling || '-',
    position.ep >= 0 ? toAlgebraic(position.ep) : '-',
    position.halfmove,
    position.fullmove,
  ].join(' ');
}

export function clonePosition(position) {
  return {
    board: position.board.slice(),
    turn: position.turn,
    castling: position.castling,
    ep: position.ep,
    halfmove: position.halfmove,
    fullmove: position.fullmove,
    kings: { [WHITE]: position.kings[WHITE], [BLACK]: position.kings[BLACK] },
    history: [],
  };
}

// Is `square` attacked by any piece of color `by`?
export function isAttacked(position, square, by) {
  const board = position.board;

  // Pawns: a white pawn attacks upward, so it must sit one rank below.
  const pawnDir = by === WHITE ? -1 : 1;
  for (const df of [-1, 1]) {
    const s = square + pawnDir * 16 + df;
    if (!(s & 0x88) && board[s] === (by | PAWN)) return true;
  }

  for (const offset of KNIGHT_OFFSETS) {
    const s = square + offset;
    if (!(s & 0x88) && board[s] === (by | KNIGHT)) return true;
  }

  for (const offset of KING_OFFSETS) {
    const s = square + offset;
    if (!(s & 0x88) && board[s] === (by | KING)) return true;
  }

  for (const [offsets, slider] of [[BISHOP_OFFSETS, BISHOP], [ROOK_OFFSETS, ROOK]]) {
    for (const offset of offsets) {
      let s = square + offset;
      while (!(s & 0x88)) {
        const piece = board[s];
        if (piece) {
          if (colorOf(piece) === by) {
            const t = typeOf(piece);
            if (t === slider || t === QUEEN) return true;
          }
          break;
        }
        s += offset;
      }
    }
  }
  return false;
}

export function inCheck(position, color = position.turn) {
  return isAttacked(position, position.kings[color], other(color));
}

function addPawnMoves(position, moves, from, to, capture) {
  const piece = position.turn | PAWN;
  const promotionRank = position.turn === WHITE ? 7 : 0;
  if (rankOf(to) === promotionRank) {
    for (const promo of [QUEEN, ROOK, BISHOP, KNIGHT]) {
      moves.push({ from, to, piece, captured: capture, promotion: promo, flags: 'promotion' });
    }
  } else {
    moves.push({ from, to, piece, captured: capture, promotion: 0, flags: capture ? 'capture' : 'quiet' });
  }
}

// Pseudo-legal moves: correct in every respect except that they may leave the
// king in check.
export function pseudoMoves(position) {
  const moves = [];
  const board = position.board;
  const us = position.turn;
  const them = other(us);

  for (let from = 0; from < 128; from++) {
    const piece = board[from];
    if (!piece || colorOf(piece) !== us) continue;
    const type = typeOf(piece);

    if (type === PAWN) {
      const dir = us === WHITE ? 16 : -16;
      const startRank = us === WHITE ? 1 : 6;
      const one = from + dir;
      if (!(one & 0x88) && !board[one]) {
        addPawnMoves(position, moves, from, one, 0);
        const two = from + dir * 2;
        if (rankOf(from) === startRank && !board[two]) {
          moves.push({ from, to: two, piece: position.turn | PAWN, captured: 0, promotion: 0, flags: 'double' });
        }
      }
      for (const df of [-1, 1]) {
        const to = from + dir + df;
        if (to & 0x88) continue;
        const target = board[to];
        if (target && colorOf(target) === them) {
          addPawnMoves(position, moves, from, to, target);
        } else if (to === position.ep) {
          moves.push({ from, to, piece: position.turn | PAWN, captured: them | PAWN, promotion: 0, flags: 'ep' });
        }
      }
      continue;
    }

    const offsets = type === KNIGHT ? KNIGHT_OFFSETS
      : type === BISHOP ? BISHOP_OFFSETS
        : type === ROOK ? ROOK_OFFSETS
          : KING_OFFSETS;  // queen and king both use the eight king offsets

    if (type === KNIGHT || type === KING) {
      for (const offset of offsets) {
        const to = from + offset;
        if (to & 0x88) continue;
        const target = board[to];
        if (!target) {
          moves.push({ from, to, piece, captured: 0, promotion: 0, flags: 'quiet' });
        } else if (colorOf(target) === them) {
          moves.push({ from, to, piece, captured: target, promotion: 0, flags: 'capture' });
        }
      }
      continue;
    }

    for (const offset of offsets) {
      let to = from + offset;
      while (!(to & 0x88)) {
        const target = board[to];
        if (!target) {
          moves.push({ from, to, piece, captured: 0, promotion: 0, flags: 'quiet' });
        } else {
          if (colorOf(target) === them) {
            moves.push({ from, to, piece, captured: target, promotion: 0, flags: 'capture' });
          }
          break;
        }
        to += offset;
      }
    }
  }

  // Castling: rights, empty path, and the king may not pass through check.
  if (us === WHITE) {
    if ((position.castling & CASTLE_WK) && !board[sq(5, 0)] && !board[sq(6, 0)]
      && !isAttacked(position, sq(4, 0), them) && !isAttacked(position, sq(5, 0), them)
      && !isAttacked(position, sq(6, 0), them)) {
      moves.push({ from: sq(4, 0), to: sq(6, 0), piece: us | KING, captured: 0, promotion: 0, flags: 'castle-k' });
    }
    if ((position.castling & CASTLE_WQ) && !board[sq(1, 0)] && !board[sq(2, 0)] && !board[sq(3, 0)]
      && !isAttacked(position, sq(4, 0), them) && !isAttacked(position, sq(3, 0), them)
      && !isAttacked(position, sq(2, 0), them)) {
      moves.push({ from: sq(4, 0), to: sq(2, 0), piece: us | KING, captured: 0, promotion: 0, flags: 'castle-q' });
    }
  } else {
    if ((position.castling & CASTLE_BK) && !board[sq(5, 7)] && !board[sq(6, 7)]
      && !isAttacked(position, sq(4, 7), them) && !isAttacked(position, sq(5, 7), them)
      && !isAttacked(position, sq(6, 7), them)) {
      moves.push({ from: sq(4, 7), to: sq(6, 7), piece: us | KING, captured: 0, promotion: 0, flags: 'castle-k' });
    }
    if ((position.castling & CASTLE_BQ) && !board[sq(1, 7)] && !board[sq(2, 7)] && !board[sq(3, 7)]
      && !isAttacked(position, sq(4, 7), them) && !isAttacked(position, sq(3, 7), them)
      && !isAttacked(position, sq(2, 7), them)) {
      moves.push({ from: sq(4, 7), to: sq(2, 7), piece: us | KING, captured: 0, promotion: 0, flags: 'castle-q' });
    }
  }

  return moves;
}

const CASTLE_MASK = new Int8Array(128).fill(15);
CASTLE_MASK[sq(4, 0)] = 15 & ~(CASTLE_WK | CASTLE_WQ);
CASTLE_MASK[sq(0, 0)] = 15 & ~CASTLE_WQ;
CASTLE_MASK[sq(7, 0)] = 15 & ~CASTLE_WK;
CASTLE_MASK[sq(4, 7)] = 15 & ~(CASTLE_BK | CASTLE_BQ);
CASTLE_MASK[sq(0, 7)] = 15 & ~CASTLE_BQ;
CASTLE_MASK[sq(7, 7)] = 15 & ~CASTLE_BK;

export function makeMove(position, move) {
  const board = position.board;
  const us = position.turn;
  const undo = {
    move,
    castling: position.castling,
    ep: position.ep,
    halfmove: position.halfmove,
    fullmove: position.fullmove,
    capturedSquare: -1,
  };

  board[move.to] = board[move.from];
  board[move.from] = 0;

  if (move.flags === 'ep') {
    const capturedSquare = move.to + (us === WHITE ? -16 : 16);
    board[capturedSquare] = 0;
    undo.capturedSquare = capturedSquare;
  }

  if (move.promotion) board[move.to] = us | move.promotion;

  if (move.flags === 'castle-k') {
    board[sq(5, rankOf(move.from))] = board[sq(7, rankOf(move.from))];
    board[sq(7, rankOf(move.from))] = 0;
  } else if (move.flags === 'castle-q') {
    board[sq(3, rankOf(move.from))] = board[sq(0, rankOf(move.from))];
    board[sq(0, rankOf(move.from))] = 0;
  }

  if (typeOf(move.piece) === KING) position.kings[us] = move.to;

  position.castling &= CASTLE_MASK[move.from] & CASTLE_MASK[move.to];
  position.ep = move.flags === 'double' ? move.from + (us === WHITE ? 16 : -16) : -1;
  position.halfmove = (typeOf(move.piece) === PAWN || move.captured) ? 0 : position.halfmove + 1;
  if (us === BLACK) position.fullmove += 1;
  position.turn = other(us);

  position.history.push(undo);
  return undo;
}

export function unmakeMove(position) {
  const undo = position.history.pop();
  if (!undo) throw new Error('no move to unmake');
  const { move } = undo;
  const us = other(position.turn);

  position.board[move.from] = move.piece;
  position.board[move.to] = move.captured && move.flags !== 'ep' ? move.captured : 0;

  if (move.promotion) position.board[move.from] = us | PAWN;
  if (move.flags === 'ep') position.board[undo.capturedSquare] = other(us) | PAWN;

  if (move.flags === 'castle-k') {
    const rank = rankOf(move.from);
    position.board[sq(7, rank)] = position.board[sq(5, rank)];
    position.board[sq(5, rank)] = 0;
  } else if (move.flags === 'castle-q') {
    const rank = rankOf(move.from);
    position.board[sq(0, rank)] = position.board[sq(3, rank)];
    position.board[sq(3, rank)] = 0;
  }

  if (typeOf(move.piece) === KING) position.kings[us] = move.from;

  position.castling = undo.castling;
  position.ep = undo.ep;
  position.halfmove = undo.halfmove;
  position.fullmove = undo.fullmove;
  position.turn = us;
}

export function legalMoves(position) {
  const out = [];
  for (const move of pseudoMoves(position)) {
    makeMove(position, move);
    if (!isAttacked(position, position.kings[other(position.turn)], position.turn)) out.push(move);
    unmakeMove(position);
  }
  return out;
}

export function perft(position, depth) {
  if (depth === 0) return 1;
  let nodes = 0;
  for (const move of pseudoMoves(position)) {
    makeMove(position, move);
    if (!isAttacked(position, position.kings[other(position.turn)], position.turn)) {
      nodes += depth === 1 ? 1 : perft(position, depth - 1);
    }
    unmakeMove(position);
  }
  return nodes;
}

export function findMove(position, from, to, promotion = 0) {
  return legalMoves(position).find((m) => m.from === from && m.to === to
    && (!promotion || m.promotion === promotion)) ?? null;
}

export function moveToUci(move) {
  const promo = move.promotion ? 'nbrq'[move.promotion - 2] : '';
  return toAlgebraic(move.from) + toAlgebraic(move.to) + promo;
}

export function moveFromUci(position, uci) {
  const from = fromAlgebraic(uci.slice(0, 2));
  const to = fromAlgebraic(uci.slice(2, 4));
  const promoChar = uci[4];
  const promotion = promoChar ? PIECE_FROM_CHAR[promoChar] : 0;
  return legalMoves(position).find((m) => m.from === from && m.to === to
    && (!promotion || m.promotion === promotion)) ?? null;
}
