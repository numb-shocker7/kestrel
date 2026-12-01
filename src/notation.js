// Long algebraic and SAN output.
import {
  PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING,
  typeOf, colorOf, fileOf, rankOf, toAlgebraic, legalMoves, makeMove, unmakeMove, inCheck,
} from './board.js';

const LETTER = { [KNIGHT]: 'N', [BISHOP]: 'B', [ROOK]: 'R', [QUEEN]: 'Q', [KING]: 'K' };

export function toSan(position, move) {
  if (move.flags === 'castle-k') return withCheckSuffix(position, move, 'O-O');
  if (move.flags === 'castle-q') return withCheckSuffix(position, move, 'O-O-O');

  const piece = typeOf(move.piece);
  const target = toAlgebraic(move.to);
  let san = '';

  if (piece === PAWN) {
    if (move.captured) san += 'abcdefgh'[fileOf(move.from)] + 'x';
    san += target;
    if (move.promotion) san += '=' + LETTER[move.promotion];
  } else {
    san += LETTER[piece];
    const rivals = legalMoves(position).filter((m) => m.to === move.to
      && typeOf(m.piece) === piece && m.from !== move.from);
    if (rivals.length) {
      const sameFile = rivals.some((m) => fileOf(m.from) === fileOf(move.from));
      const sameRank = rivals.some((m) => rankOf(m.from) === rankOf(move.from));
      if (!sameFile) san += 'abcdefgh'[fileOf(move.from)];
      else if (!sameRank) san += String(rankOf(move.from) + 1);
      else san += toAlgebraic(move.from);
    }
    if (move.captured) san += 'x';
    san += target;
  }
  return withCheckSuffix(position, move, san);
}

function withCheckSuffix(position, move, san) {
  makeMove(position, move);
  const checked = inCheck(position);
  const replies = legalMoves(position);
  unmakeMove(position);
  if (!checked) return san;
  return san + (replies.length === 0 ? '#' : '+');
}
