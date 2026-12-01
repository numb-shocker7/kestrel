#!/usr/bin/env node
// UCI entry point: `node bin/kestrel.js`, then talk to it like any other engine.
import { createInterface } from 'node:readline';
import { createEngine, handleCommand } from '../src/uci.js';

const engine = createEngine();
const rl = createInterface({ input: process.stdin, terminal: false });

const write = (line) => {
  if (line === '__quit__') process.exit(0);
  process.stdout.write(line + '\n');
};

rl.on('line', (line) => handleCommand(engine, line, write));
