import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

/** Reads KEY="value" lines, enough for our own .env files. */
export const readEnv = (file) => Object.fromEntries([...readFileSync(file, 'utf8').matchAll(/^([A-Z_]+)="?([^"\r\n]*)"?/gm)].map(([, key, value]) => [key, value]));

export default async function run(root) {
  const api = path.join(root, 'apps/api');
  const results = [];
  const check = async (what, work) => results.push([what, await Promise.resolve().then(work).then(() => null, (e) => e.message)]);
  const need = (ok, message) => {
    if (!ok) throw new Error(message);
  };
  await check(`Node ${process.versions.node}`, () => need(Number(process.versions.node.split('.')[0]) >= 24, 'Install Node 24 or newer from nodejs.org'));
  await check('The settings of both apps', () => {
    need(existsSync(path.join(api, '.env')), 'Run: cp apps/api/.env.example apps/api/.env');
    need(existsSync(path.join(root, 'apps/web/.env.local')), 'Run: cp apps/web/.env.example apps/web/.env.local');
  });
  await check('The database answers and has the three businesses', async () => {
    const { Client } = createRequire(path.join(api, 'package.json'))('pg');
    const client = new Client({ connectionString: readEnv(path.join(api, '.env')).DATABASE_URL, connectionTimeoutMillis: 5_000 });
    await client.connect().catch((e) => need(false, e.code === 'ECONNREFUSED' ? 'Start it with: pnpm db:up' : `${e.message}. Run: pnpm db:migrate`));
    try {
      const { rows } = await client.query('SELECT count(*)::int AS n FROM businesses').catch(() => need(false, 'Run: pnpm db:migrate'));
      need(rows[0].n >= 3, 'Run: pnpm db:seed');
    } finally {
      await client.end();
    }
  });
  return results;
}
