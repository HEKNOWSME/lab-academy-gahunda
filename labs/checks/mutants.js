import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const FILE = 'src/weekly.ts';
/** Bugs people really make. Your tests must turn red for each of them. */
const MUTANTS = [
  ['adds seven times 24 hours: an hour off after the clocks change', '.add({ weeks: week })', '', [["d.toZonedDateTime", 'day.toZonedDateTime({ timeZone, plainTime }).epochMilliseconds', 'day.toZonedDateTime({ timeZone, plainTime }).epochMilliseconds + week * 604_800_000']]],
  ['forgets the time zone of the business', 'timeZone, plainTime }).epoch', "timeZone: 'UTC', plainTime }).epoch"],
  ['starts a week late', 'let week = 0;', 'let week = 1;'],
  ['plays every day', '.add({ weeks: week })', '.add({ days: week })'],
  ['plays on closed days', '!closed.includes(day.toString())', 'true'],
  ['counts a closed day as a match', 'dates.length < times && week < 104', 'week < times'],
  ['gives one match too many', 'dates.length < times', 'dates.length <= times'],
  ['accepts no weeks at all', 'times < 1', 'times < 0'],
  ['accepts half a week', '!Number.isInteger(times) || ', ''],
  ['refuses a whole year', 'times > 52', 'times >= 52'],
  ['accepts more than a year', ' || times > 52', ''],
];

/** The tests of the learner against one version of weekly.ts, without changing a file. True when they pass. */
function testsPass(kit, source) {
  const { resolve } = createRequire(path.join(kit, 'package.json'));
  const vitest = path.join(path.dirname(resolve('vitest/package.json')), 'vitest.mjs');
  return new Promise((done) => {
    const child = spawn(process.execPath, [vitest, 'run', 'src/weekly.test.ts', '--config', path.join(import.meta.dirname, 'mutants.config.js'), '--root', kit], { cwd: kit, env: { ...process.env, MUTANT: source ?? '' }, stdio: 'pipe' });
    let out = '';
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (d) => (out += d));
    child.on('close', (code) => done({ ok: code === 0, out }));
  });
}

export default async function run(root) {
  const kit = path.join(root, 'packages/kit');
  const source = readFileSync(path.join(kit, FILE), 'utf8');
  const right = await testsPass(kit, source);
  if (!right.ok) return [['Your tests pass on the code as it is', `They fail, or there are none:\n${right.out.trim().split('\n').slice(-12).join('\n      ')}`]];
  const versions = MUTANTS.map(([bug, find, replace, more = []]) => {
    let text = source.replace(find, replace);
    for (const [, from, to] of more) text = text.replace(from, to);
    if (text === source) throw new Error(`weekly.ts has changed: cannot plant "${bug}"`);
    return [bug, text];
  });
  const results = [['Your tests pass on the code as it is', null]];
  // A few at a time: each one starts a process.
  for (let i = 0; i < versions.length; i += 4) {
    const some = versions.slice(i, i + 4);
    const answers = await Promise.all(some.map(([, text]) => testsPass(kit, text)));
    some.forEach(([bug], j) => results.push([`They catch code that ${bug}`, answers[j].ok ? 'Every test still passes. Which example would show this bug?' : null]));
  }
  return results;
}
