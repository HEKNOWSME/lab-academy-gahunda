import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';

const SECRET = `never-in-a-browser-${randomUUID()}`;
const service = { id: '01938f5e-0000-7000-8000-000000000001', name: 'Consultation', minutes: 30, price: { amount: 5000, currency: 'RWF' }, deposit: null };
const businesses = [
  ['ineza-clinic', 'Ineza Clinic'],
  ['remera-five', 'Remera Five'],
].map(([slug, name]) => ({ slug, name, about: 'Fictional.', timeZone: 'Africa/Kigali', currency: 'RWF', queue: false, payments: 'off', files: false, assistant: false, hours: [{ weekday: 1, opens: '08:00', closes: '12:00' }], services: [service], resources: [] }));

/** Plays the API and counts, so the check sees what the web app asks for and how often. */
async function fakeApi() {
  const api = { asked: [], broken: false };
  const server = createServer((req, res) => {
    const { pathname, searchParams } = new URL(req.url, 'http://api');
    api.asked.push(pathname);
    const send = (status, body) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
    const [, , slug, what] = pathname.split('/');
    const business = businesses.find((b) => b.slug === slug);
    if (api.broken) send(500, { type: 'x', title: 'Something went wrong on our side', status: 500, code: 'INTERNAL' });
    else if (!slug) send(200, businesses);
    else if (!business) send(404, { type: 'x', title: 'Not found', status: 404, code: 'NOT_FOUND' });
    else if (what) send(200, { day: searchParams.get('day'), timeZone: 'Africa/Kigali', slots: [] });
    else send(200, business);
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  return Object.assign(api, { url: `http://127.0.0.1:${server.address().port}`, count: (p) => api.asked.filter((a) => a === p).length, close: () => (server.closeAllConnections(), server.close()) });
}

const freePort = () =>
  new Promise((done) => {
    const probe = createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => done(port));
    });
  });

/** Builds the site and starts it, as Vercel would, in front of the API above. */
export default async function run(root) {
  const web = path.join(root, 'apps/web');
  const { resolve } = createRequire(path.join(web, 'package.json'));
  const next = path.join(path.dirname(resolve('next/package.json')), 'dist/bin/next');
  const api = await fakeApi();
  const env = { ...process.env, API_URL: api.url, PROXY_SECRET: SECRET, NEXT_TELEMETRY_DISABLED: '1' };
  let site;
  const results = [];
  const check = async (what, work) => results.push([what, await work().then((p) => p ?? null, (e) => e.message)]);
  try {
    let out = '';
    const build = spawn(process.execPath, [next, 'build'], { cwd: web, env });
    for (const stream of [build.stdout, build.stderr]) stream.on('data', (d) => (out += d));
    const code = await new Promise((done) => build.on('close', done));
    if (code !== 0) return [['The site builds', out.trim().split('\n').slice(-15).join('\n      ')]];
    results.push(['The site builds', null]);

    const port = await freePort();
    site = spawn(process.execPath, [next, 'start', '--port', String(port)], { cwd: web, env, stdio: 'ignore' });
    const get = async (p) => {
      const res = await fetch(`http://127.0.0.1:${port}${p}`);
      return { status: res.status, html: await res.text() };
    };
    for (let i = 0; ; i++) {
      if (await fetch(`http://127.0.0.1:${port}/sign-in`).then((r) => r.ok, () => false)) break;
      if (i > 60) throw new Error('The site did not start');
      await new Promise((done) => setTimeout(done, 250));
    }

    await check('The list of businesses is part of the built page: it is there while the API is down', async () => {
      api.broken = true;
      const { html } = await get('/');
      api.broken = false;
      return html.includes('Remera Five') ? null : 'The page waits for the API at every visit. What changes rarely can be cached.';
    });
    await check('A business is asked for once for ten visitors, and its free times for each of them', async () => {
      for (let i = 0; i < 10; i++) await get('/ineza-clinic');
      const [business, times] = [api.count('/businesses/ineza-clinic'), api.count('/businesses/ineza-clinic/availability')];
      if (times < 10) return `Free times were asked for ${times} times: somebody would be shown a time that is gone.`;
      return business <= 1 ? null : `The API was asked ${business} times for something that changes once a month.`;
    });
    await check('A failure is not remembered', async () => {
      api.broken = true;
      await get('/remera-five');
      api.broken = false;
      for (let i = 0; i < 8; i++) {
        if ((await get('/remera-five')).html.includes('Which day?')) return null;
        await new Promise((done) => setTimeout(done, 500));
      }
      return 'The API was down for one moment, and the page of Remera Five still does not come.';
    });
    await check('Nothing private is in the files a browser gets', async () => {
      const dir = path.join(web, '.next/static');
      const leaks = readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) => /\.(js|css|map|json|txt)$/.test(f) && [SECRET, api.url].some((s) => readFileSync(path.join(dir, f), 'utf8').includes(s)));
      return leaks.length ? `A secret or the address of the API is in ${leaks.join(', ')}` : null;
    });
  } finally {
    site?.kill();
    api.close();
  }
  return results;
}
