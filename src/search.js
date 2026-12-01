// Alpha-beta search: iterative deepening, transposition table, quiescence,
// killer moves and a history heuristic.

import {
  PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING,
  WHITE, BLACK, typeOf, colorOf, makeMove, unmakeMove, pseudoMoves, isAttacked,
  inCheck, moveToUci,
} from './board.js';
import { evaluate, VALUE, MATE } from './eval.js';
import { hashOf } from './zobrist.js';

const TT_FLAG = { EXACT: 0, LOWER: 1, UPPER: 2 };

export function createSearchState() {
  return {
    tt: new Map(),
    killers: [],
    history: new Int32Array(128 * 128),
    nodes: 0,
    aborted: false,
    deadline: Infinity,
  };
}

function scoreMove(state, position, move, ply, ttMove) {
  if (ttMove && move.from === ttMove.from && move.to === ttMove.to && move.promotion === ttMove.promotion) return 1e7;
  if (move.captured) {
    const victim = VALUE[typeOf(move.captured)] ?? 0;
    const attacker = VALUE[typeOf(move.piece)] ?? 0;
    return 1e6 + victim * 10 - attacker;
  }
  if (move.promotion) return 9e5 + VALUE[move.promotion];
  const killers = state.killers[ply];
  if (killers) {
    if (killers[0] && sameMove(killers[0], move)) return 8e5;
    if (killers[1] && sameMove(killers[1], move)) return 7e5;
  }
  return state.history[move.from * 128 + move.to];
}

function sameMove(a, b) {
  return a.from === b.from && a.to === b.to && a.promotion === b.promotion;
}

function quiescence(state, position, alpha, beta, ply) {
  state.nodes += 1;
  const standPat = evaluate(position);
  if (standPat >= beta) return beta;
  if (standPat > alpha) alpha = standPat;

  const moves = pseudoMoves(position).filter((m) => m.captured || m.promotion);
  moves.sort((a, b) => scoreMove(state, position, b, ply, null) - scoreMove(state, position, a, ply, null));

  for (const move of moves) {
    makeMove(position, move);
    if (isAttacked(position, position.kings[other(position.turn)], position.turn)) {
      unmakeMove(position);
      continue;
    }
    const score = -quiescence(state, position, -beta, -alpha, ply + 1);
    unmakeMove(position);
    if (score >= beta) return beta;
    if (score > alpha) alpha = score;
  }
  return alpha;
}

const other = (color) => color ^ 8;

function negamax(state, position, depth, alpha, beta, ply) {
  if ((state.nodes & 1023) === 0 && Date.now() > state.deadline) {
    state.aborted = true;
    return 0;
  }
  state.nodes += 1;

  const check = inCheck(position);
  if (check) depth += 1;          // check extension
  if (depth <= 0) return quiescence(state, position, alpha, beta, ply);

  const hash = hashOf(position);
  const entry = state.tt.get(hash);
  let ttMove = null;
  if (entry) {
    ttMove = entry.move;
    if (entry.depth >= depth) {
      if (entry.flag === TT_FLAG.EXACT) return entry.score;
      if (entry.flag === TT_FLAG.LOWER && entry.score >= beta) return entry.score;
      if (entry.flag === TT_FLAG.UPPER && entry.score <= alpha) return entry.score;
    }
  }

  const moves = pseudoMoves(position);
  moves.sort((a, b) => scoreMove(state, position, b, ply, ttMove) - scoreMove(state, position, a, ply, ttMove));

  let bestScore = -Infinity;
  let bestMove = null;
  let legal = 0;
  const originalAlpha = alpha;

  for (const move of moves) {
    makeMove(position, move);
    if (isAttacked(position, position.kings[other(position.turn)], position.turn)) {
      unmakeMove(position);
      continue;
    }
    legal += 1;
    const score = -negamax(state, position, depth - 1, -beta, -alpha, ply + 1);
    unmakeMove(position);

    if (state.aborted) return 0;

    if (score > bestScore) {
      bestScore = score;
      bestMove = move;
    }
    if (score > alpha) alpha = score;
    if (alpha >= beta) {
      if (!move.captured) {
        const killers = state.killers[ply] ?? (state.killers[ply] = [null, null]);
        if (!sameMove(killers[0] ?? { from: -1, to: -1 }, move)) {
          killers[1] = killers[0];
          killers[0] = move;
        }
        state.history[move.from * 128 + move.to] += depth * depth;
      }
      break;
    }
  }

  if (legal === 0) {
    return check ? -MATE + ply : 0;    // checkmate or stalemate
  }

  const flag = bestScore <= originalAlpha ? TT_FLAG.UPPER
    : bestScore >= beta ? TT_FLAG.LOWER
      : TT_FLAG.EXACT;
  state.tt.set(hash, { depth, score: bestScore, flag, move: bestMove });
  if (state.tt.size > 400000) state.tt.clear();

  return bestScore;
}

export function search(position, options = {}) {
  const {
    maxDepth = 64,
    timeMs = 2000,
    onInfo = null,
    state = createSearchState(),
  } = options;

  state.nodes = 0;
  state.aborted = false;
  state.deadline = Number.isFinite(timeMs) ? Date.now() + timeMs : Infinity;

  let bestMove = null;
  let bestScore = 0;
  let completedDepth = 0;
  let previousBest = null;

  for (let depth = 1; depth <= maxDepth; depth++) {
    const moves = pseudoMoves(position);
    moves.sort((a, b) => scoreMove(state, position, b, 0, previousBest) - scoreMove(state, position, a, 0, previousBest));

    let alpha = -Infinity;
    let iterationBest = null;
    let iterationScore = -Infinity;

    for (const move of moves) {
      makeMove(position, move);
      if (isAttacked(position, position.kings[other(position.turn)], position.turn)) {
        unmakeMove(position);
        continue;
      }
      const value = -negamax(state, position, depth - 1, -Infinity, -alpha, 1);
      unmakeMove(position);
      if (state.aborted) break;
      if (value > iterationScore) {
        iterationScore = value;
        iterationBest = move;
      }
      if (value > alpha) alpha = value;
    }
    if (state.aborted) break;
    if (!iterationBest) break;            // no legal moves: mate or stalemate

    bestMove = iterationBest;
    bestScore = iterationScore;
    completedDepth = depth;
    previousBest = iterationBest;

    if (onInfo) {
      onInfo({
        depth,
        score: bestScore,
        nodes: state.nodes,
        timeMs: Date.now() - (state.deadline - timeMs),
        pv: [moveToUci(bestMove)],
      });
    }
    if (Math.abs(bestScore) > MATE - 100) break;
  }

  return { bestMove, score: bestScore, depth: completedDepth, nodes: state.nodes, state };
}

export { TT_FLAG };
