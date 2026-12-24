// Runs every suite at once. Each one drives its own browser, so they do not
// share state; output is held back and printed per suite, failures in full.
//
//   npm run dev &     (or: python3 -m http.server 8099)
//   npm test          (or: node tests/run.mjs smoke editor)

import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';

const ALL = ['smoke', 'wall', 'offline', 'flashbang', 'editor', 'advanced', 'creative', 'gif-library'];
const wanted = process.argv.slice(2);
const queue = wanted.length ? wanted : ALL;

const run = (name) => new Promise((resolve) => {
  const started = Date.now();
  const child = spawn(process.execPath, [`tests/${name}.mjs`], { env: process.env });
  let output = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (chunk) => { output += chunk; });
  child.on('close', (code) => resolve({ name, code, output, seconds: (Date.now() - started) / 1000 }));
});

await run('make-fixtures');
const started = Date.now();
const failed = [];
const lanes = Math.max(2, Math.min(4, availableParallelism()));
await Promise.all(Array.from({ length: lanes }, async () => {
  while (queue.length) {
    const result = await run(queue.shift());
    const passes = result.output.match(/^PASS/gm)?.length || 0;
    console.log(`${result.code ? 'FAIL' : 'ok  '}  ${result.name.padEnd(12)} ${String(passes).padStart(3)} checks  ${result.seconds.toFixed(1)}s`);
    if (result.code) failed.push(result);
  }
}));

for (const { name, output } of failed) console.log(`\n--- ${name} ---\n${output.split('\n').filter((line) => !line.startsWith('PASS')).join('\n')}`);
console.log(`\n${failed.length ? `${failed.length} suites failed` : 'All suites passed'} in ${((Date.now() - started) / 1000).toFixed(0)}s`);
process.exit(failed.length ? 1 : 0);
