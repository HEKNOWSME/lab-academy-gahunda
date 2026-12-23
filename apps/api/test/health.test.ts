/** @module-tag lab23 */
import { Logger } from '@nestjs/common';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { createTestApp, type TestApp } from './app.js';

let t: TestApp;
beforeAll(async () => {
  t = await createTestApp();
  await t.reset();
});
afterAll(() => t.close());

it('is healthy only when its database answers', async () => {
  expect(await t.call('GET', '/health')).toMatchObject({ status: 200, body: { status: 'ok' } });
  const broken = vi.spyOn(t.api, '$queryRaw').mockRejectedValue(new Error('connection refused to 10.0.0.5'));
  const res = await t.call('GET', '/health');
  broken.mockRestore();
  expect(res.status).toBe(503);
  // Anybody can ask: they learn that we are down, not where our database lives.
  expect(JSON.stringify(res.body)).not.toContain('10.0.0.5');
});

it('gives every request one id, and keeps the one of the proxy when it looks like an id', async () => {
  const id = async (given?: string) => (await t.call('GET', '/businesses', { headers: given ? { 'x-request-id': given } : {} })).headers.get('x-request-id');
  expect(await id('from-the-proxy-1')).toBe('from-the-proxy-1');
  const [one, two] = [await id(), await id()];
  expect(one).toMatch(/^[\w-]{8,64}$/);
  expect(one).not.toBe(two);
  // It is written to the log: not whatever a stranger sends.
  expect(await id('x" level="fatal')).not.toContain('fatal');
});

it('writes one line for each request: what, how it went and how long, and nobody’s data', async () => {
  const log = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  const res = await t.call('GET', '/businesses/ineza-clinic?phone=0788123456', { headers: { 'x-manage-token': 'my-secret-token' } });
  const lines = () => log.mock.calls.map(([line]) => String(line)).filter((l) => l.startsWith('{'));
  await expect.poll(lines).toHaveLength(1);
  const [line] = lines();
  log.mockRestore();
  expect(JSON.parse(line!)).toEqual({ id: res.headers.get('x-request-id'), method: 'GET', path: '/businesses/ineza-clinic', status: 200, ms: expect.any(Number) });
});
