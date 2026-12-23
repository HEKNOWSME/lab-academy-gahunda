/** @module-tag lab13 */
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import type { Business } from '@gahunda/contract';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { createTestApp, type TestApp } from './app.js';

let t: TestApp;
let pitches: Business;
beforeAll(async () => {
  t = await createTestApp();
  await t.reset();
  pitches = await t.business('remera-five');
});
afterAll(() => t.close());

/** How often the API asks the database while it answers. */
async function queries(work: () => Promise<unknown>): Promise<number> {
  const query = vi.spyOn(pg.Client.prototype, 'query');
  try {
    await work();
    return query.mock.calls.length;
  } finally {
    query.mockRestore();
  }
}
const book = async (day: string, hour: number) => {
  const res = await t.call('POST', '/businesses/remera-five/bookings', {
    headers: { 'idempotency-key': randomUUID() },
    body: { customerName: 'Eric', customerPhone: '+250788123456', serviceId: pitches.services[0]!.id, startsAt: `${day}T${hour}:00:00+02:00` },
  });
  expect(res.status).toBe(201);
};

it('asks as often for twelve bookings as for two', async () => {
  const headers = await t.signIn('patrick@remera.example');
  const list = (day: string) => queries(async () => expect((await t.call('GET', `/staff/remera-five/bookings?day=${day}`, { headers })).status).toBe(200));
  for (let i = 0; i < 2; i++) await book('2027-01-05', 10 + i);
  for (let i = 0; i < 12; i++) await book('2027-01-06', 10 + i);
  const [two, twelve] = [await list('2027-01-05'), await list('2027-01-06')];
  expect(two).toBeGreaterThan(0);
  expect(twelve).toBe(two);
});

it('asks as often for the free times of two pitches as of one', async () => {
  const free = (resource = '') => queries(async () => expect((await t.call('GET', `/businesses/remera-five/availability?service=${pitches.services[0]!.id}&day=2027-01-05${resource}`)).status).toBe(200));
  const both = await free();
  expect(both).toBe(await free(`&resource=${pitches.resources[0]!.id}`));
});
