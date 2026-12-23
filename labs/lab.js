#!/usr/bin/env node
// pnpm lab            the list, and what is done
// pnpm lab 14         runs the checks of lab 14 and writes down that they passed
// pnpm lab done       runs the checks of every lab you finished (GitHub does this at each push)
// pnpm lab 14 show    what the worked solution changes
// pnpm lab 14 take    puts the worked solution in place, to go on with the next lab
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { labs, TEMPLATE } from './labs.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const DONE = path.join(root, 'labs/done.json');
const PACKAGES = { kit: 'packages/kit', contract: 'packages/contract', web: 'apps/web', api: 'apps/api' };
const readDone = () => (existsSync(DONE) ? JSON.parse(readFileSync(DONE, 'utf8')) : []);

/** Starts a tool of a package without a shell, so it works the same on Windows, macOS and Linux. */
function tool(cwd, name, bin, args) {
  const require = createRequire(path.join(root, cwd, 'package.json'));
  const manifest = require.resolve(`${name}/package.json`);
  const file = JSON.parse(readFileSync(manifest, 'utf8')).bin;
  return new Promise((done) => {
    const child = spawn(process.execPath, [path.join(path.dirname(manifest), typeof file === 'string' ? file : file[bin]), ...args], { cwd: path.join(root, cwd), stdio: 'inherit' });
    child.on('close', (code) => done(code === 0));
  });
}

/** The apps use the built packages, so a change there counts only after this. */
const buildPackages = async () => (await Promise.all(['packages/kit', 'packages/contract'].map((cwd) => tool(cwd, 'typescript', 'tsc', ['-p', 'tsconfig.build.json'])))).every(Boolean);

async function check(list) {
  let ok = await buildPackages();
  for (const [key, cwd] of Object.entries(PACKAGES)) {
    const here = list.filter((l) => l[key]);
    if (!here.length) continue;
    const files = [...new Set(here.flatMap((l) => l[key]))].map((f) => `${f}.test`);
    ok = (await tool(cwd, 'vitest', 'vitest', ['run', ...files, '--tags-filter', here.map((l) => `lab${l.n}`).join(' || ')])) && ok;
  }
  for (const lab of list.filter((l) => l.script)) {
    console.log(`\nLab ${lab.n}: ${lab.title}`);
    const { default: run } = await import(`./checks/${lab.script}`);
    for (const [what, problem] of await run(root)) {
      console.log(problem ? `  ✗ ${what}\n      ${problem}` : `  ✓ ${what}`);
      if (problem) ok = false;
    }
  }
  return ok;
}

const git = (...args) => spawnSync('git', args, { cwd: root, encoding: 'utf8' });
function solution(lab, how) {
  const [from, to] = [`lab-${String(lab.n).padStart(2, '0')}-start`, `lab-${String(lab.n).padStart(2, '0')}-done`];
  const got = git('fetch', '--quiet', '--no-tags', process.env.LAB_TEMPLATE ?? TEMPLATE, `+refs/tags/${from}:refs/labs/${from}`, `+refs/tags/${to}:refs/labs/${to}`);
  if (got.status !== 0) return fail(`Cannot fetch the solution:\n${got.stderr}`);
  if (how === 'show') return void spawnSync('git', ['diff', `refs/labs/${from}`, `refs/labs/${to}`], { cwd: root, stdio: 'inherit' });
  if (git('status', '--porcelain').stdout.trim()) return fail('Commit your work first: this writes over your files, and a commit brings them back.');
  const changed = git('diff', '--name-status', '--no-renames', `refs/labs/${from}`, `refs/labs/${to}`).stdout.trim().split('\n').map((l) => l.split('\t'));
  const files = changed.filter(([kind]) => kind !== 'D').map(([, file]) => file);
  const taken = git('checkout', `refs/labs/${to}`, '--', ...files);
  if (taken.status !== 0) return fail(taken.stderr);
  console.log(`The solution of lab ${lab.n} is in place:\n${files.map((f) => `  ${f}`).join('\n')}\nRead it with "git diff --cached", then run "pnpm lab ${lab.n}".`);
}
function fail(message) {
  console.error(message);
  process.exitCode = 1;
}

const [which, how] = process.argv.slice(2);
const done = readDone();
const lab = labs.find((l) => String(l.n) === which);
if (!which) {
  for (const l of labs) console.log(`${done.includes(l.n) ? '✓' : ' '} ${String(l.n).padStart(2)}  ${l.title.padEnd(36)} ${l.build}`);
  console.log('\nRun the checks of a lab with "pnpm lab 1". See labs/README.md.');
} else if (which === 'done') {
  if (!done.length) console.log('No lab is finished yet. "pnpm lab 1" writes down that lab 1 passed.');
  else if (!(await check(labs.filter((l) => done.includes(l.n) && l.n !== 0)))) fail(`\nSomething that worked does not work any more (labs ${done.join(', ')}).`);
} else if (!lab) {
  fail(`There is no lab "${which}" with checks here. "pnpm lab" shows the list.`);
} else if (how === 'show' || how === 'take') {
  solution(lab, how);
} else if (await check([lab])) {
  if (!done.includes(lab.n)) writeFileSync(DONE, `${JSON.stringify([...done, lab.n].sort((a, b) => a - b))}\n`);
  console.log(`\n✓ Lab ${lab.n} is done. Commit it, labs/done.json too: GitHub then keeps checking it.`);
} else {
  fail(`\nLab ${lab.n} is not done yet. The first failing check above is the next step.\nStuck? "pnpm lab ${lab.n} show" shows the worked solution.`);
}
