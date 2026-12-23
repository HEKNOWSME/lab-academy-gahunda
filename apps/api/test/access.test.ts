import { randomUUID } from 'node:crypto';
import { RequestMethod } from '@nestjs/common';
import { ModulesContainer } from '@nestjs/core';
import { MeSchema, StaffBookingSchema, type Business } from '@gahunda/contract';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ACCESS } from '../src/auth/access.js';
import { createTestApp, MONDAY, type TestApp } from './app.js';

let t: TestApp;
let clinic: Business;
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(() => t.close());
beforeEach(async () => {
  t.at(MONDAY);
  await t.reset();
  clinic = await t.business('ineza-clinic');
});

const book = async (business: Business, startsAt: string) => {
  const res = await t.call('POST', `/businesses/${business.slug}/bookings`, {
    headers: { 'idempotency-key': randomUUID() },
    body: { customerName: 'Aline', customerPhone: '+250788123456', serviceId: business.services[0]!.id, startsAt },
  });
  expect(res.status).toBe(201);
};

describe('signing in', { tags: ['lab15'] }, () => {
  it('opens a session in a cookie no script can read, and closes it on the server', async () => {
    const res = await t.call('POST', '/auth/sign-in', { body: { email: 'GRACE@ineza.example', password: 'gahunda-local-only' } });
    expect(res.status).toBe(204);
    expect(res.headers.get('set-cookie')).toMatch(/HttpOnly; SameSite=Lax/);
    const headers = { cookie: res.headers.get('set-cookie')!.split(';')[0]! };
    expect(MeSchema.parse((await t.call('GET', '/auth/me', { headers })).body).businesses).toEqual([{ slug: 'ineza-clinic', name: 'Ineza Clinic', role: 'OWNER' }]);
    await t.call('POST', '/auth/sign-out', { headers });
    // The old cookie, kept by a thief.
    expect((await t.call('GET', '/auth/me', { headers })).status).toBe(401);
  });

  it('says the same for a wrong password and an unknown address', async () => {
    const wrong = await t.call('POST', '/auth/sign-in', { body: { email: 'grace@ineza.example', password: 'no' } });
    const unknown = await t.call('POST', '/auth/sign-in', { body: { email: 'nobody@ineza.example', password: 'no' } });
    expect([wrong.status, unknown.status]).toEqual([401, 401]);
    expect({ ...wrong.body, requestId: '' }).toEqual({ ...unknown.body, requestId: '' });
  });

  it('ends after two weeks, and stores no token', async () => {
    const headers = await t.signIn('grace@ineza.example');
    const [session] = await t.prisma.session.findMany();
    expect(headers.cookie).not.toContain(session!.tokenHash);
    t.at('2027-01-18T04:59:00Z');
    expect((await t.call('GET', '/auth/me', { headers })).status).toBe(200);
    t.at('2027-01-18T05:00:00Z');
    expect((await t.call('GET', '/auth/me', { headers })).status).toBe(401);
  });

  it('refuses a form on another site that borrows the cookie', async () => {
    const headers = await t.signIn('grace@ineza.example');
    const res = await t.call('POST', '/auth/sign-out', { headers: { ...headers, origin: 'https://evil.example' } });
    expect([res.status, res.body.code]).toEqual([403, 'BAD_ORIGIN']);
    expect((await t.call('POST', '/auth/sign-out', { headers: { ...headers, origin: 'http://web.test' } })).status).toBe(204);
  });
});

describe('who may do what', { tags: ['lab16'] }, () => {
  it('every route says who may use it', () => {
    const open: string[] = [];
    for (const module of t.app.get(ModulesContainer).values()) {
      for (const { metatype } of module.controllers.values()) {
        const proto = (metatype as { prototype: Record<string, object> }).prototype;
        for (const name of Object.getOwnPropertyNames(proto)) {
          const handler = proto[name]!;
          const method = Reflect.getMetadata('method', handler) as RequestMethod | undefined;
          if (method === undefined || name === 'constructor') continue;
          if (!Reflect.getMetadata(ACCESS, handler) && !Reflect.getMetadata(ACCESS, metatype as object)) open.push(`${(metatype as { name: string }).name}.${name}`);
        }
      }
    }
    expect(open).toEqual([]);
  });

  it('shows a business its bookings, and never another one\'s', async () => {
    await book(clinic, '2027-01-05T09:00:00+02:00');
    await book(await t.business('remera-five'), '2027-01-05T09:00:00+02:00');
    const grace = await t.signIn('grace@ineza.example');
    const patrick = await t.signIn('patrick@remera.example');
    const mine = await t.call('GET', '/staff/ineza-clinic/bookings', { headers: grace });
    expect(mine.body.items.map((b: unknown) => StaffBookingSchema.parse(b).serviceName)).toEqual(['Consultation']);
    const id: string = mine.body.items[0].id;

    expect((await t.call('GET', '/staff/ineza-clinic/bookings')).status).toBe(401);
    expect((await t.call('GET', '/staff/ineza-clinic/bookings', { headers: patrick })).status).toBe(403);
    // The attack that works on many real APIs: my business in the address, your booking's id behind it.
    const theft = await t.call('PATCH', `/staff/remera-five/bookings/${id}`, { headers: patrick, body: { status: 'CANCELLED' } });
    expect(theft.status).toBe(404);
    expect((await t.prisma.booking.findUniqueOrThrow({ where: { id } })).status).toBe('CONFIRMED');
  });

  it('moves a booking along its states and nowhere else', { tags: ['lab14'] }, async () => {
    await book(clinic, '2027-01-05T09:00:00+02:00');
    const headers = await t.signIn('diane@ineza.example');
    const { id } = (await t.call('GET', '/staff/ineza-clinic/bookings?day=2027-01-05', { headers })).body.items[0];
    const to = (status: string) => t.call('PATCH', `/staff/ineza-clinic/bookings/${id}`, { headers, body: { status } });
    expect((await to('DONE')).body.code).toBe('ILLEGAL_TRANSITION');
    expect((await to('ARRIVED')).body.status).toBe('ARRIVED');
    expect((await to('DONE')).body.status).toBe('DONE');
    expect((await to('CONFIRMED')).status).toBe(409);
  });

  it('pages without repeating a booking when new ones arrive', { tags: ['lab13'] }, async () => {
    for (const hour of ['09', '10', '11']) await book(clinic, `2027-01-05T${hour}:00:00+02:00`);
    const headers = await t.signIn('diane@ineza.example');
    const page = (cursor = '') => t.call('GET', `/staff/ineza-clinic/bookings?limit=2${cursor && `&cursor=${cursor}`}`, { headers });
    const first = (await page()).body;
    // Earlier than everything on the first page: an offset would now show 10:00 twice.
    await book(clinic, '2027-01-05T08:00:00+02:00');
    const second = (await page(first.nextCursor)).body;
    const starts = [...first.items, ...second.items].map((b: { startsAt: string }) => b.startsAt.slice(11, 16));
    expect(starts).toEqual(['07:00', '08:00', '09:00']);
    expect(second.nextCursor).toBeNull();
    expect((await page('nonsense')).status).toBe(400);
  });
});

it('answers when it is healthy, and with a problem for an unknown address', { tags: ['lab10'] }, async () => {
  expect((await t.call('GET', '/health')).body).toEqual({ status: 'ok' });
  expect((await t.call('GET', '/nowhere')).body.code).toBe('NOT_FOUND');
});
