/** @module-tag lab15 */
import { expect, it } from 'vitest';
import { checkPassword, hashPassword } from './password.js';

it('opens with the password and nothing else, and never makes the same hash twice', async () => {
  const [one, two] = await Promise.all([hashPassword('amata n’ubuki'), hashPassword('amata n’ubuki')]);
  expect(one).not.toBe(two);
  expect(one).not.toContain('amata');
  expect(await checkPassword('amata n’ubuki', one)).toBe(true);
  expect(await checkPassword('amata', one)).toBe(false);
  expect(await checkPassword('amata n’ubuki', 'plain-text-from-an-old-table')).toBe(false);
});

it('is slow for a thief who has the table', async () => {
  await hashPassword('warm up');
  const started = performance.now();
  await hashPassword('guess');
  // Fast hashes such as SHA-256 take a thousandth of a millisecond.
  expect(performance.now() - started).toBeGreaterThan(30);
});
