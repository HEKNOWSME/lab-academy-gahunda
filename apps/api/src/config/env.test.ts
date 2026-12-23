/** @module-tag lab11 */
import { expect, it } from 'vitest';
import { validateEnv } from './env.js';

const good = { DATABASE_URL: 'postgresql://a:b@localhost:5432/x', APP_SECRET: 'a'.repeat(32), WEB_ORIGIN: 'https://gahunda.example/' };
const complaint = (over: Record<string, unknown>) => {
  try {
    validateEnv({ ...good, ...over });
  } catch (error) {
    return (error as Error).message;
  }
  return 'accepted';
};

it('turns text into what the code needs, and fills in what may be left out', () => {
  expect(validateEnv({ ...good, PORT: '4100', RUN_JOBS: 'false' })).toMatchObject({ PORT: 4100, RUN_JOBS: false, WEB_ORIGIN: 'https://gahunda.example' });
  expect(validateEnv(good)).toMatchObject({ PORT: 4000, RUN_JOBS: true, NODE_ENV: 'development' });
});

it.each([
  ['a missing setting', { DATABASE_URL: undefined }, 'DATABASE_URL'],
  ['an address of another kind', { DATABASE_URL: 'mysql://a:b@localhost/x' }, 'DATABASE_URL'],
  ['a port that is not a number', { PORT: 'http' }, 'PORT'],
  ['a secret that can be guessed', { APP_SECRET: 'secret' }, 'APP_SECRET'],
  ['production without the secret between the two apps', { NODE_ENV: 'production' }, 'PROXY_SECRET'],
  ['a bucket without its keys', { S3_BUCKET: 'files' }, 'S3_ACCESS_KEY_ID'],
])('does not start with %s, and names it', (_, over, name) => expect(complaint(over)).toContain(name));

it('never repeats the value: this message ends up in a log', () => {
  const said = complaint({ APP_SECRET: 'hunter2' });
  expect(said).toContain('APP_SECRET');
  expect(said).not.toContain('hunter2');
});
