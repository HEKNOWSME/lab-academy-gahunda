import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

const STEPS = [
  [/--frozen-lockfile/, 'installs exactly what the lock file says', 'pnpm install --frozen-lockfile'],
  [/pnpm build/, 'builds both apps', 'pnpm build'],
  [/pnpm typecheck/, 'checks the types', 'pnpm typecheck'],
  [/pnpm test/, 'runs the tests', 'pnpm test'],
  [/image:\s*postgres/, 'gives the tests a real PostgreSQL', 'a service with image: postgres:19-alpine'],
  [/pnpm e2e/, 'books in a real browser', 'pnpm e2e'],
  [/pull_request/, 'runs on pull requests, before the change is in', 'on: pull_request'],
  [/permissions:\s*\n\s+contents: read/, 'may read the code and nothing more', 'permissions: contents: read'],
];
const isLocal = (url) => ['localhost', '127.0.0.1'].includes(url.hostname);

export default async function run(root) {
  const file = path.join(root, '.github/workflows/ci.yml');
  const yaml = existsSync(file) ? readFileSync(file, 'utf8').replace(/#.*$/gm, '') : '';
  const results = STEPS.map(([step, what, hint]) => [`Your CI ${what}`, step.test(yaml) ? null : `.github/workflows/ci.yml has no "${hint}"`]);

  const where = path.join(root, 'labs/live.json');
  if (!existsSync(where)) return [...results, ['The product is live', 'Write your two addresses in labs/live.json: { "web": "https://…", "api": "https://…" }']];
  const live = JSON.parse(readFileSync(where, 'utf8'));
  const [web, api] = [new URL(live.web), new URL(live.api)];
  const check = async (what, work) => results.push([what, await work().then((p) => p ?? null, (e) => `${e.message}${e.cause ? ` (${e.cause.code ?? e.cause.message})` : ''}`)]);
  // A sleeping free server needs up to a minute for its first answer.
  const get = (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(70_000) });
  await check('Both addresses use HTTPS', async () => ([web, api].every((u) => u.protocol === 'https:' || isLocal(u)) ? null : 'A cookie sent over HTTP can be read on the way'));
  await check('The API is healthy, and so is its database', async () => {
    const res = await get(new URL('/health', api));
    return res.ok ? null : `${api.host}/health answers ${res.status}`;
  });
  await check('The web app shows a business that comes from the API', async () => {
    const [first] = await (await get(new URL('/businesses', api))).json();
    if (!first) return 'The API has no business yet: add one';
    const res = await get(new URL(`/${first.slug}`, web));
    return res.ok && (await res.text()).includes('Which day?') ? null : `${web.host}/${first.slug} answers ${res.status} without the booking page`;
  });
  await check('Another site cannot act in a visitor’s name', async () => {
    const res = await get(new URL('/auth/sign-out', api), { method: 'POST', headers: { origin: 'https://evil.example' } });
    return res.status === 403 ? null : `The API answered ${res.status} to a form of another site. Is WEB_ORIGIN set?`;
  });
  await check('An error says nothing about the inside', async () => {
    const text = await (await get(new URL('/businesses/%00', api))).text();
    return /node_modules|at .+\.js:\d+|postgres(ql)?:\/\//i.test(text) ? 'The answer shows a stack trace or an address' : null;
  });
  return results;
}
