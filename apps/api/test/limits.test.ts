import { randomUUID } from 'node:crypto';
import { ProblemSchema, type Business } from '@gahunda/contract';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { PER_ACCOUNT } from '../src/auth/sessions.service.js';
import { RateLimitsService } from '../src/limits/rate-limits.service.js';
import { pgCode } from '../src/prisma/db-errors.js';
import { createTestApp, MONDAY, type TestApp } from './app.js';

let t: TestApp;
let studio: Business;
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(() => t.close());
beforeEach(async () => {
  t.at(MONDAY);
  await t.reset();
  studio = await t.business('studio-nyota');
});

const idOf = async (slug: string) => (await t.prisma.business.findUniqueOrThrow({ where: { slug } })).id;
const book = (business: Business, service: string, startsAt: string) =>
  t.call('POST', `/businesses/${business.slug}/bookings`, {
    headers: { 'idempotency-key': randomUUID() },
    body: { customerName: 'Aline', customerPhone: '+250788123456', serviceId: business.services.find((s) => s.name === service)!.id, startsAt },
  });

describe('the second wall: Row-Level Security', { tags: ['lab16'] }, () => {
  it('shows a business its own bookings, and nobody\'s when the code forgets to say whose', async () => {
    await book(studio, 'Cut', '2027-01-05T10:00:00+02:00');
    await book(await t.business('ineza-clinic'), 'Consultation', '2027-01-05T10:00:00+02:00');
    const [nyota, ineza] = [await idOf('studio-nyota'), await idOf('ineza-clinic')];
    // No `where` at all: the mistake that shows one customer another one's data.
    expect((await t.api.forTenant(nyota, (tx) => tx.booking.findMany())).map((b) => b.businessId)).toEqual([nyota]);
    expect(await t.api.booking.count()).toBe(0);
    expect(await t.api.idempotencyKey.count()).toBe(0);
    // Both are there, as the owner of the tables can see.
    expect(await t.prisma.booking.count()).toBe(2);
    expect((await t.api.forTenant(nyota, (tx) => tx.booking.updateMany({ where: { businessId: ineza }, data: { status: 'CANCELLED' } }))).count).toBe(0);
  });

  it('refuses a row written for somebody else', async () => {
    const { id: _, ...row } = await t.prisma.booking.findFirstOrThrow({ where: { reference: (await book(studio, 'Cut', '2027-01-05T10:00:00+02:00')).body.reference } });
    const other = { ...row, reference: 'AAAAAA', startsAt: new Date('2027-01-06T08:00:00Z'), endsAt: new Date('2027-01-06T09:00:00Z') };
    const error = await idOf('ineza-clinic').then((id) => t.api.forTenant(id, (tx) => tx.booking.create({ data: other }))).catch((e: unknown) => e);
    expect(pgCode(error)).toBe('42501');
  });

  it('holds because the API is not the owner, and may do only what it does', async () => {
    const [me] = await t.api.$queryRaw<{ name: string; free: boolean }[]>`SELECT rolname::text AS name, rolsuper OR rolbypassrls AS free FROM pg_roles WHERE rolname = current_user`;
    expect(me).toEqual({ name: 'gahunda_app', free: false });
    const refused = async (work: Promise<unknown>) => pgCode(await work.catch((e: unknown) => e));
    expect(await refused(t.api.booking.deleteMany())).toBe('42501');
    expect(await refused(t.api.service.updateMany({ data: { priceAmount: 1 } }))).toBe('42501');
    expect(await refused(t.api.$executeRaw`ALTER TABLE bookings DISABLE ROW LEVEL SECURITY`)).toBe('42501');
  });

  it('covers every table the API can change that belongs to a business, also the ones added later', async () => {
    const open = await t.prisma.$queryRaw<{ name: string }[]>`
      SELECT c.relname::text AS name FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid AND a.attname = 'business_id'
      WHERE c.relkind = 'r' AND NOT c.relrowsecurity AND c.relnamespace = 'public'::regnamespace
        AND has_any_column_privilege('gahunda_app', c.oid, 'INSERT, UPDATE')`;
    expect(open).toEqual([]);
  });
});

describe('rate limits', { tags: ['lab17'] }, () => {
  const tryToSignIn = (headers: Record<string, string>, email = 'grace@ineza.example') => t.call('POST', '/auth/sign-in', { headers, body: { email, password: 'guess' } });

  it('lets a burst through to one of many at once, then says when to come back', async () => {
    const limits = t.app.get(RateLimitsService);
    const rule = { name: 'test', times: 5, seconds: 60 };
    const take = (who: string) => limits.take(rule, who).then(() => 'ok', (e: { retryAfter?: number }) => e.retryAfter);
    const answers = await Promise.all(Array.from({ length: 20 }, () => take('a')));
    expect(answers.filter((a) => a === 'ok')).toHaveLength(5);
    expect(answers.filter((a) => a === 12)).toHaveLength(15);
    expect(await take('b')).toBe('ok');
    t.at(MONDAY.getTime() + 11_000);
    expect(await take('a')).toBe(1);
    t.at(MONDAY.getTime() + 12_000);
    expect([await take('a'), await take('a')]).toEqual(['ok', 12]);
    // A quiet hour fills the bucket, and not more than the bucket.
    t.at(MONDAY.getTime() + 3_600_000);
    expect((await Promise.all(Array.from({ length: 9 }, () => take('a')))).filter((a) => a === 'ok')).toHaveLength(5);
  });

  it('stops guessing passwords, one visitor at a time, and stores no address', async () => {
    const thief = { 'x-visitor-ip': '203.0.113.7' };
    const answers = [];
    for (let i = 0; i < 21; i++) answers.push(await tryToSignIn(thief, `nobody${i}@ineza.example`));
    expect(answers.slice(0, 20).every((a) => a.status === 401)).toBe(true);
    const last = answers[20]!;
    expect([last.status, ProblemSchema.parse(last.body).code, last.headers.get('retry-after')]).toEqual([429, 'TOO_MANY_REQUESTS', '30']);
    expect((await tryToSignIn({ 'x-visitor-ip': '203.0.113.8' })).status).toBe(401);
    expect(JSON.stringify(await t.prisma.rateLimit.findMany())).not.toContain('203.0.113');
  });

  it('stops many visitors who guess at one account', async () => {
    const limits = t.app.get(RateLimitsService);
    for (let i = 0; i < PER_ACCOUNT.times; i++) await limits.take(PER_ACCOUNT, 'grace@ineza.example');
    expect((await tryToSignIn({}, 'GRACE@ineza.example')).status).toBe(429);
    expect((await tryToSignIn({}, 'diane@ineza.example')).status).toBe(401);
  });

  it('believes the visitor\'s address only from the web app', async () => {
    // Without the secret, a new made-up address on every try changes nothing.
    const answers = [];
    for (let i = 0; i < 21; i++) answers.push(await tryToSignIn({ 'x-visitor-ip': `198.51.100.${i}`, 'x-proxy-secret': 'guessed' }));
    expect(answers[20]!.status).toBe(429);
  });
});

describe('a time held for a deposit', { tags: ['lab14'] }, () => {
  const MORNING = '2027-01-06T10:00:00+02:00';
  const starts = async (day: string) => {
    const service = studio.services.find((s) => s.name === 'Box braids')!.id;
    return (await t.call('GET', `/businesses/studio-nyota/availability?service=${service}&day=${day}`)).body.slots.map((s: { startsAt: string }) => s.startsAt);
  };

  it('is given back after half an hour without anybody doing anything', async () => {
    const res = await book(studio, 'Box braids', MORNING);
    expect(res.body).toMatchObject({ status: 'PENDING', deposit: { amount: 10_000 }, expiresAt: '2027-01-04T05:30:00.000Z' });
    t.at('2027-01-04T05:29:59Z');
    expect(await starts('2027-01-06')).not.toContain('2027-01-06T08:00:00.000Z');
    expect((await book(studio, 'Box braids', MORNING)).status).toBe(409);
    t.at('2027-01-04T05:30:00Z');
    expect(await starts('2027-01-06')).toContain('2027-01-06T08:00:00.000Z');
    // Ten people see it come free; the first of them gets it.
    const answers = await Promise.all(Array.from({ length: 10 }, () => book(studio, 'Box braids', MORNING)));
    expect(answers.filter((a) => a.status === 201)).toHaveLength(1);
    const path = `/businesses/studio-nyota/bookings/${res.body.reference}`;
    expect((await t.call('GET', path, { headers: { 'x-manage-token': res.body.manageToken } })).body).toMatchObject({ status: 'CANCELLED', expiresAt: null });
  });

  it('stays when the studio has the deposit in time, and cannot be confirmed after', async () => {
    const headers = await t.signIn('keza@nyota.example');
    const id = async (startsAt: string) => {
      const { reference } = (await book(studio, 'Box braids', startsAt)).body;
      return (await t.prisma.booking.findFirstOrThrow({ where: { reference } })).id;
    };
    const [paid, late] = [await id(MORNING), await id('2027-01-07T10:00:00+02:00')];
    const confirm = (booking: string) => t.call('PATCH', `/staff/studio-nyota/bookings/${booking}`, { headers, body: { status: 'CONFIRMED' } });
    expect((await confirm(paid)).body.status).toBe('CONFIRMED');
    t.at('2027-01-04T06:00:00Z');
    expect((await confirm(late)).status).toBe(409);
    const list = (await t.call('GET', '/staff/studio-nyota/bookings', { headers })).body.items;
    expect(list.map((b: { status: string }) => b.status)).toEqual(['CONFIRMED', 'CANCELLED']);
  });
});
