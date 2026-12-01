// Static evaluation: material, piece-square tables, pawn structure, bishop
// pair, rook files and a simple king shield. Scores are centipawns from the
// side-to-move's point of view, which is what negamax expects.

import { PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING, WHITE, BLACK, typeOf, colorOf, fileOf, rankOf, sq } from './board.js';

export const VALUE = { [PAWN]: 100, [KNIGHT]: 320, [BISHOP]: 335, [ROOK]: 500, [QUEEN]: 950, [KING]: 0 };
export const MATE = 100000;

// Tables are written from White's side with rank 8 first, so they read like a
// board. Black mirrors them vertically.
const PST_SRC = {
  [PAWN]: [
    0, 0, 0, 0, 0, 0, 0, 0,
    50, 50, 50, 50, 50, 50, 50, 50,
    10, 10, 20, 30, 30, 20, 10, 10,
    5, 5, 10, 25, 25, 10, 5, 5,
    0, 0, 0, 20, 20, 0, 0, 0,
    5, -5, -10, 0, 0, -10, -5, 5,
    5, 10, 10, -20, -20, 10, 10, 5,
    0, 0, 0, 0, 0, 0, 0, 0,
  ],
  [KNIGHT]: [
    -50, -40, -30, -30, -30, -30, -40, -50,
    -40, -20, 0, 0, 0, 0, -20, -40,
    -30, 0, 10, 15, 15, 10, 0, -30,
    -30, 5, 15, 20, 20, 15, 5, -30,
    -30, 0, 15, 20, 20, 15, 0, -30,
    -30, 5, 10, 15, 15, 10, 5, -30,
    -40, -20, 0, 5, 5, 0, -20, -40,
    -50, -40, -30, -30, -30, -30, -40, -50,
  ],
  [BISHOP]: [
    -20, -10, -10, -10, -10, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 10, 10, 5, 0, -10,
    -10, 5, 5, 10, 10, 5, 5, -10,
    -10, 0, 10, 10, 10, 10, 0, -10,
    -10, 10, 10, 10, 10, 10, 10, -10,
    -10, 5, 0, 0, 0, 0, 5, -10,
    -20, -10, -10, -10, -10, -10, -10, -20,
  ],
  [ROOK]: [
    0, 0, 0, 0, 0, 0, 0, 0,
    5, 10, 10, 10, 10, 10, 10, 5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    -5, 0, 0, 0, 0, 0, 0, -5,
    0, 0, 0, 5, 5, 0, 0, 0,
  ],
  [QUEEN]: [
    -20, -10, -10, -5, -5, -10, -10, -20,
    -10, 0, 0, 0, 0, 0, 0, -10,
    -10, 0, 5, 5, 5, 5, 0, -10,
    -5, 0, 5, 5, 5, 5, 0, -5,
    0, 0, 5, 5, 5, 5, 0, -5,
    -10, 5, 5, 5, 5, 5, 0, -10,
    -10, 0, 5, 0, 0, 0, 0, -10,
    -20, -10, -10, -5, -5, -10, -10, -20,
  ],
  [KING]: [
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30,
    -20, -30, -30, -40, -40, -30, -30, -20,
    -10, -20, -20, -20, -20, -20, -20, -10,
    20, 20, 0, 0, 0, 0, 20, 20,
    20, 30, 10, 0, 0, 10, 30, 20,
  ],
};

// Convert the reading-order tables into a lookup by 0x88 square.
const PST = {};
for (const [piece, rows] of Object.entries(PST_SRC)) {
  PST[piece] = new Int16Array(128);
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      // row 0 is rank 8
      PST[piece][sq(f, 7 - r)] = rows[r * 8 + f];
    }
  }
}

const KING_ENDGAME = new Int16Array(128);
for (let r = 0; r < 8; r++) {
  for (let f = 0; f < 8; f++) {
    const centre = 3.5;
    const distance = Math.max(Math.abs(f - centre), Math.abs(r - centre));
    KING_ENDGAME[sq(f, r)] = Math.round((7 - distance) * 6);
  }
}

function collectPawns(position) {
  const squares = { [WHITE]: [], [BLACK]: [] };
  const files = { [WHITE]: new Int8Array(8), [BLACK]: new Int8Array(8) };
  for (let s = 0; s < 128; s++) {
    const piece = position.board[s];
    if (!piece || typeOf(piece) !== PAWN) continue;
    const color = colorOf(piece);
    squares[color].push(s);
    files[color][fileOf(s)] += 1;
  }
  return { squares, files };
}

// A pawn is passed when no enemy pawn on its file or an adjacent file stands in
// front of it. Worth more the further it has advanced.
function passedBonus(color, s, enemyPawns) {
  const file = fileOf(s);
  const rank = rankOf(s);
  for (const e of enemyPawns) {
    const df = Math.abs(fileOf(e) - file);
    if (df > 1) continue;
    const ahead = color === WHITE ? rankOf(e) > rank : rankOf(e) < rank;
    if (ahead) return 0;
  }
  const advance = color === WHITE ? rank : 7 - rank;
  return 10 + advance * 8;
}

export function evaluate(position) {
  let score = 0;
  let phase = 0;                     // rough material count for endgame blending
  const { squares: pawnSquares, files } = collectPawns(position);

  const pieceCounts = { [WHITE]: {}, [BLACK]: {} };
  for (let s = 0; s < 128; s++) {
    const piece = position.board[s];
    if (!piece) continue;
    const type = typeOf(piece);
    const color = colorOf(piece);
    pieceCounts[color][type] = (pieceCounts[color][type] ?? 0) + 1;
    if (type !== KING && type !== PAWN) phase += VALUE[type];
  }

  const endgame = phase < 1800;

  for (let s = 0; s < 128; s++) {
    const piece = position.board[s];
    if (!piece) continue;
    const type = typeOf(piece);
    const color = colorOf(piece);
    const sign = color === WHITE ? 1 : -1;
    const tableSquare = color === WHITE ? s : sq(fileOf(s), 7 - rankOf(s));

    score += sign * VALUE[type];
    if (type === KING) {
      score += sign * (endgame ? KING_ENDGAME[s] : PST[KING][tableSquare]);
    } else {
      score += sign * PST[type][tableSquare];
    }

    if (type === PAWN) {
      const file = fileOf(s);
      if (files[color][file] > 1) score -= sign * 14;
      const neighbours = files[color][file - 1] ?? 0;
      const neighbours2 = files[color][file + 1] ?? 0;
      if (neighbours === 0 && neighbours2 === 0) score -= sign * 18;
      score += sign * passedBonus(color, s, pawnSquares[color === WHITE ? BLACK : WHITE]);
    }

    if (type === ROOK) {
      const file = fileOf(s);
      if (files[color][file] === 0) {
        const enemyFile = files[color === WHITE ? BLACK : WHITE][file];
        score += sign * (enemyFile === 0 ? 22 : 11);
      }
    }

    if (type === KING && !endgame) {
      // pawn shield: reward friendly pawns one and two squares in front
      const forward = color === WHITE ? 16 : -16;
      let shield = 0;
      for (const df of [-1, 0, 1]) {
        const one = s + forward + df;
        const two = s + forward * 2 + df;
        if (!(one & 0x88) && position.board[one] === (color | PAWN)) shield += 8;
        else if (!(two & 0x88) && position.board[two] === (color | PAWN)) shield += 4;
      }
      score += sign * shield;
    }
  }

  for (const color of [WHITE, BLACK]) {
    const sign = color === WHITE ? 1 : -1;
    if ((pieceCounts[color][BISHOP] ?? 0) >= 2) score += sign * 32;
  }
  score += position.turn === WHITE ? 8 : -8;   // tempo belongs to the side to move

  return position.turn === WHITE ? score : -score;
}
