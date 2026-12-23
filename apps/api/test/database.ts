import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { Client } from 'pg';

export const PROXY_SECRET = 'test-secret-between-the-two-apps-32';

/** As many databases as test files that run at once: files never see each other's bookings. */
export const WORKERS = 5;

/** Databases of their own on the development server, made new for every run. TEST_SERVER_URL signs in as the server's owner. */
const server = new URL(process.env.TEST_SERVER_URL ?? 'postgresql://gahunda:gahunda@127.0.0.1:5441/gahunda');
/** Two runs at the same time need two names: TEST_DB=gahunda_other pnpm test */
const name = process.env.TEST_DB ?? 'gahunda_test';
const at = (database: string) => Object.assign(new URL(server), { pathname: `/${database}` });
const MIGRATIONS = 'prisma/migrations';
/** Any number, as long as every run uses the same one. */
const SETUP_LOCK = 20270104;

/** One finished database for each version of the migrations: copying it takes a tenth of a second, migrating five seconds. */
function templateName(): string {
  const hash = createHash('sha256');
  for (const file of readdirSync(MIGRATIONS, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.sql')).sort()) {
    hash.update(file.replaceAll('\\', '/')).update(readFileSync(join(MIGRATIONS, file)));
  }
  return `gahunda_tpl_${hash.digest('hex').slice(0, 12)}`;
}

export default async function setup(): Promise<void> {
  const admin = new Client({ connectionString: server.href });
  await admin.connect().catch(() => {
    throw new Error(`No PostgreSQL at ${server.host}. Start it with "pnpm db:up"`);
  });
  const template = templateName();
  const { resolve } = createRequire(import.meta.url);
  const app = at(template);
  app.username = app.password = 'gahunda_app';
  const env = { ...process.env, DATABASE_URL: app.href, DIRECT_URL: at(template).href };
  const run = (...args: string[]) => execFileSync(process.execPath, args, { env, stdio: 'pipe' });
  try {
    // Roles belong to the whole server, so two runs take turns here. The lock goes when the connection closes.
    await admin.query('SELECT pg_advisory_lock($1)', [SETUP_LOCK]);
    const { rows } = await admin.query<{ datname: string }>(`SELECT datname FROM pg_database WHERE datname LIKE 'gahunda\\_tpl\\_%'`);
    if (!rows.some((r) => r.datname === template)) {
      await admin.query(`CREATE DATABASE ${template}`);
      try {
        run(resolve('prisma/build/index.js'), 'migrate', 'deploy');
      } catch (error) {
        await admin.query(`DROP DATABASE ${template} WITH (FORCE)`);
        throw new Error(`The migrations do not run:\n${String((error as { stderr?: unknown }).stderr ?? error)}`);
      }
    }
    // The same step as after every real migration.
    run('--import', 'tsx', 'prisma/app-role.ts');
    // Of older migrations. Kept while several versions are tested side by side.
    if (!process.env.TEST_DB) for (const { datname } of rows) if (datname !== template) await admin.query(`DROP DATABASE IF EXISTS ${datname} WITH (FORCE)`);
    for (let i = 1; i <= WORKERS; i++) {
      const copy = `${name}_${i}`;
      await admin.query(`DROP DATABASE IF EXISTS ${copy} WITH (FORCE)`);
      await admin.query(`CREATE DATABASE ${copy} TEMPLATE ${template}`);
      // Not waiting for the disk at every commit: a power cut may cost a test its data, never a customer.
      await admin.query(`ALTER DATABASE ${copy} SET synchronous_commit = off`);
    }
  } finally {
    await admin.end();
  }
  app.pathname = `/${name}`;
  Object.assign(process.env, { DATABASE_URL: app.href, DIRECT_URL: at(name).href, PROXY_SECRET, RUN_JOBS: 'false', APP_SECRET: 'test-secret-that-is-at-least-32-long', WEB_ORIGIN: 'http://web.test', NODE_ENV: 'test', ...(process.env.EVALS ? {} : { GEMINI_API_KEY: 'test', GROQ_API_KEY: 'test', ASSISTANT_DAILY_TOKENS: '20000' }) });
}
