import test from 'node:test';
import assert from 'node:assert/strict';
import { createEngine, handleCommand } from '../src/uci.js';
import { toFen } from '../src/board.js';

function run(lines) {
  const engine = createEngine();
  const out = [];
  for (const line of lines) handleCommand(engine, line, (l) => out.push(l));
  return out;
}

test('handshake and readyok', () => {
  const out = run(['uci', 'isready']);
  assert.ok(out.includes('uciok'));
  assert.ok(out.includes('readyok'));
  assert.ok(out.some((l) => l.startsWith('id name')));
});

test('position with moves sets the expected fen', () => {
  const engine = createEngine();
  handleCommand(engine, 'position startpos moves e2e4 e7e5 g1f3', () => {});
  assert.equal(toFen(engine.position), 'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2');
});

test('go returns a bestmove', () => {
  const out = run(['position startpos', 'go movetime 300']);
  const best = out.find((l) => l.startsWith('bestmove'));
  assert.ok(best);
  assert.match(best, /^bestmove [a-h][1-8][a-h][1-8]/);
});

test('illegal move in position is rejected', () => {
  const engine = createEngine();
  assert.throws(() => handleCommand(engine, 'position startpos moves e2e5', () => {}), /illegal/);
});
