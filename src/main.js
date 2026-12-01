// Board UI. The engine runs in a worker so the page stays responsive while it
// thinks; this file owns the position, the click-to-move interaction and the
// small amount of state the panel displays.

import {
  parseFen, START_FEN, makeMove, unmakeMove, legalMoves, toFen, toAlgebraic,
  typeOf, colorOf, moveFromUci, moveToUci, isAttacked, other,
  PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING, WHITE, BLACK,
} from './board.js';
import { toSan } from './notation.js';

const GLYPH = {
  [WHITE | PAWN]: '♙', [WHITE | KNIGHT]: '♘', [WHITE | BISHOP]: '♗',
  [WHITE | ROOK]: '♖', [WHITE | QUEEN]: '♕', [WHITE | KING]: '♔',
  [BLACK | PAWN]: '♟', [BLACK | KNIGHT]: '♞', [BLACK | BISHOP]: '♝',
  [BLACK | ROOK]: '♜', [BLACK | QUEEN]: '♛', [BLACK | KING]: '♚',
};

const state = {
  position: parseFen(START_FEN),
  history: [],
  selected: -1,
  targets: [],
  flipped: false,
  thinking: false,
  lastMove: null,
  playerColor: WHITE,
  depth: 6,
  worker: null,
};

const $ = (sel) => document.querySelector(sel);
const boardEl = $('#board');

function squareName(s) {
  return toAlgebraic(s);
}

function buildBoard() {
  boardEl.innerHTML = '';
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 8; col++) {
      const rank = state.flipped ? row : 7 - row;
      const file = state.flipped ? 7 - col : col;
      const square = rank * 16 + file;
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = `square ${(file + rank) % 2 === 0 ? 'dark' : 'light'}`;
      cell.dataset.square = String(square);
      cell.setAttribute('aria-label', squareName(square));
      cell.addEventListener('click', () => onSquare(square));
      boardEl.appendChild(cell);
    }
  }
}

function render() {
  const cells = boardEl.querySelectorAll('.square');
  cells.forEach((cell) => {
    const square = Number(cell.dataset.square);
    const piece = state.position.board[square];
    cell.textContent = piece ? GLYPH[piece] : '';
    cell.classList.toggle('selected', square === state.selected);
    cell.classList.toggle('target', state.targets.includes(square));
    cell.classList.toggle('last', Boolean(state.lastMove
      && (state.lastMove.from === square || state.lastMove.to === square)));
    cell.classList.toggle('check', typeOf(piece) === KING && colorOf(piece) === state.position.turn && inCheckNow());
  });
  $('#fen').textContent = toFen(state.position);
  renderMoves();
  renderStatus();
}

function inCheckNow() {
  const { position } = state;
  return isAttacked(position, position.kings[position.turn], other(position.turn));
}

function renderStatus() {
  const legal = legalMoves(state.position);
  const side = state.position.turn === WHITE ? 'White' : 'Black';
  if (legal.length === 0) {
    $('#status').textContent = isKingAttacked() ? `${side} is checkmated` : 'Stalemate';
  } else if (state.thinking) {
    $('#status').textContent = 'Engine thinking…';
  } else {
    $('#status').textContent = `${side} to move`;
  }
}

function renderMoves() {
  const list = $('#moves');
  list.innerHTML = '';
  state.history.forEach((entry, i) => {
    const row = document.createElement('li');
    row.innerHTML = `<span class="num">${Math.floor(i / 2) + 1}${i % 2 === 0 ? '.' : '…'}</span> ${entry.san}`;
    list.appendChild(row);
  });
  list.scrollTop = list.scrollHeight;
}

function onSquare(square) {
  if (state.thinking) return;
  const { position } = state;

  if (state.selected >= 0 && state.targets.includes(square)) {
    const move = legalMoves(position).find((m) => m.from === state.selected && m.to === square);
    if (move) {
      playMove(move);
      return;
    }
  }

  const piece = position.board[square];
  if (piece && colorOf(piece) === position.turn) {
    state.selected = square;
    state.targets = legalMoves(position).filter((m) => m.from === square).map((m) => m.to);
  } else {
    state.selected = -1;
    state.targets = [];
  }
  render();
}

function playMove(move) {
  const san = toSan(state.position, move);
  makeMove(state.position, move);
  state.history.push({ uci: moveToUci(move), san });
  state.lastMove = move;
  state.selected = -1;
  state.targets = [];
  render();
  if (!checkGameOver()) askEngine();
}

function checkGameOver() {
  const legal = legalMoves(state.position);
  if (legal.length === 0) {
    $('#evalFill').style.height = isKingAttacked() ? '100%' : '50%';
    return true;
  }
  return false;
}

function askEngine() {
  if (state.position.turn === state.playerColor) return;
  state.thinking = true;
  renderStatus();
  state.worker.postMessage({
    fen: toFen(state.position),
    moves: [],
    timeMs: 1200,
    maxDepth: state.depth,
  });
}

function engineReply(bestmove) {
  state.thinking = false;
  if (!bestmove) { render(); return; }
  const move = moveFromUci(state.position, bestmove);
  if (!move) { render(); return; }
  const san = toSan(state.position, move);
  makeMove(state.position, move);
  state.history.push({ uci: bestmove, san });
  state.lastMove = move;
  render();
  checkGameOver();
}

function setEvalBar(score) {
  // Score is from the side to move; convert to White's point of view.
  const whiteScore = state.position.turn === WHITE ? score : -score;
  const clamped = Math.max(-800, Math.min(800, whiteScore));
  const percent = 50 + (clamped / 800) * 50;
  $('#evalFill').style.height = `${percent}%`;
  $('#evalScore').textContent = (whiteScore / 100).toFixed(2);
}

function newGame() {
  state.position = parseFen(START_FEN);
  state.history = [];
  state.lastMove = null;
  state.selected = -1;
  state.targets = [];
  state.thinking = false;
  $('#evalFill').style.height = '50%';
  $('#evalScore').textContent = '0.00';
  render();
  if (state.playerColor === BLACK) askEngine();
}

function undo() {
  if (state.thinking) return;
  // Take back the engine's reply and the player's move.
  for (let i = 0; i < 2 && state.position.history.length; i++) {
    unmakeMove(state.position);
    state.history.pop();
  }
  state.lastMove = null;
  state.selected = -1;
  state.targets = [];
  render();
}

// A deep link makes a position shareable: ?moves=e2e4,e7e5,g1f3 plays a line
// from the start, or ?fen=<fen> loads a position directly.
function applyDeepLink() {
  const params = new URLSearchParams(window.location.search);
  const fen = params.get('fen');
  const moves = params.get('moves');
  if (fen) {
    try {
      state.position = parseFen(fen);
      state.history = [];
      state.lastMove = null;
      return true;
    } catch {
      return false;
    }
  }
  if (!moves) return false;
  const line = moves.split(/[,\s]+/).filter(Boolean);
  for (const uci of line) {
    const move = moveFromUci(state.position, uci);
    if (!move) break;
    const san = toSan(state.position, move);
    makeMove(state.position, move);
    state.history.push({ uci, san });
    state.lastMove = move;
  }
  return line.length > 0;
}

function init() {
  buildBoard();

  state.worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  state.worker.onmessage = (event) => {
    const data = event.data;
    if (data.type === 'info') {
      setEvalBar(data.score);
      $('#engineInfo').textContent = `depth ${data.depth} · ${(data.nodes / 1000).toFixed(0)}k nodes · ${(data.timeMs / 1000).toFixed(1)}s`;
    } else if (data.type === 'bestmove') {
      engineReply(data.bestmove);
    }
  };

  $('#new').addEventListener('click', newGame);
  $('#undo').addEventListener('click', undo);
  $('#flip').addEventListener('click', () => { state.flipped = !state.flipped; buildBoard(); render(); });
  $('#side').addEventListener('change', (e) => {
    state.playerColor = e.target.value === 'black' ? BLACK : WHITE;
    newGame();
  });
  $('#depth').addEventListener('change', (e) => { state.depth = Number(e.target.value); });

  render();
  if (applyDeepLink()) {
    render();
    askEngine();
  }
}

document.addEventListener('DOMContentLoaded', init);
