/** @module-tag lab21 */
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { ConfigService } from '@nestjs/config';
import type { Booking, Business } from '@gahunda/contract';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { signWebhook, verifyWebhook } from '../src/common/webhook-signature.js';
import { JobsService } from '../src/jobs/jobs.service.js';
import { webhookSecret } from '../src/payments/payments.config.js';
import { PracticeMobileMoney } from '../src/payments/provider.js';
import type { Prisma } from '../src/generated/prisma/client.js';
import { pgCode } from '../src/prisma/db-errors.js';
import { createTestApp, MONDAY, type TestApp } from './app.js';

let t: TestApp;
let jobs: JobsService;
let studio: Business;
let secret: string;
let now: number;
const at = (time: string | number) => t.at((now = new Date(time).getTime()));
beforeAll(async () => {
  t = await createTestApp();
  jobs = t.app.get(JobsService);
  secret = webhookSecret(t.app.get(ConfigService));
});
afterAll(() => t.close());
beforeEach(async () => {
  at(MONDAY.getTime());
  await t.reset();
  studio = await t.business('studio-nyota');
});

const THURSDAY = '2027-01-07T10:00:00+02:00';
type Mine = { reference: string; manageToken: string };
async function book(): Promise<Mine> {
  const res = await t.call('POST', '/businesses/studio-nyota/bookings', {
    headers: { 'idempotency-key': randomUUID() },
    body: { customerName: 'Aline', customerPhone: '+250788123456', customerEmail: 'aline@example.com', serviceId: studio.services.find((s) => s.deposit)!.id, startsAt: THURSDAY },
  });
  expect(res.status).toBe(201);
  return res.body;
}
const on = (b: Mine, method: string, path = '', body?: object) => t.call<Booking>(method, `/businesses/studio-nyota/bookings/${b.reference}${path}`, { headers: { 'x-manage-token': b.manageToken }, body });
const pay = (b: Mine, phone = '0788123456') => on(b, 'POST', '/payment', { phone });
const read = async (b: Mine) => (await on(b, 'GET')).body;
const idOf = async (slug: string) => (await t.prisma.business.findUniqueOrThrow({ where: { slug } })).id;
const ledger = async () => (await t.prisma.ledgerEntry.findMany({ orderBy: { createdAt: 'asc' } })).map((l) => l.amount);

/** What the provider would send about its newest payment, or about the one given. */
function tell(type: string, over: object = {}, sign: { secret?: string; time?: number; body?: string } = {}) {
  const { reference, amount, currency } = t.bank.asked.at(-1)!;
  const body = { id: `evt_${randomUUID()}`, type, reference, amount, currency, ...over };
  const signature = signWebhook(sign.secret ?? secret, sign.body ?? JSON.stringify(body), new Date(sign.time ?? now));
  return t.call('POST', '/webhooks/mobile-money', { body, headers: { 'x-signature': signature } });
}
async function paidBooking() {
  const booking = await book();
  await pay(booking);
  expect((await tell('payment.paid')).status).toBe(204);
  return booking;
}

describe('paying the deposit', () => {
  it('asks the phone, and books when the money is there', async () => {
    const booking = await book();
    const res = await pay(booking);
    expect(res).toMatchObject({ status: 202, body: { status: 'PENDING', payment: 'STARTED' } });
    expect(t.bank.asked).toMatchObject([{ phone: '+250788123456', amount: studio.services.find((s) => s.deposit)!.deposit!.amount, currency: 'RWF' }]);
    expect(await ledger()).toEqual([]);
    await tell('payment.paid');
    expect(await read(booking)).toMatchObject({ status: 'CONFIRMED', payment: 'PAID', expiresAt: null });
    expect(await ledger()).toEqual([10_000]);
    await jobs.runDue();
    expect(t.post.mails.map((m) => m.subject)).toEqual(['Booked: Studio Nyota, Thursday 7 January at 10:00']);
  });

  it('asks once when the button is pressed five times', async () => {
    const booking = await book();
    const all = await Promise.all(Array.from({ length: 5 }, () => pay(booking)));
    expect(all.map((r) => r.status)).toEqual([202, 202, 202, 202, 202]);
    expect(t.bank.asked).toHaveLength(1);
    expect(await t.prisma.payment.count()).toBe(1);
  });

  it('can be tried again after a "no", with another number', async () => {
    const booking = await book();
    await pay(booking);
    await tell('payment.failed');
    expect(await read(booking)).toMatchObject({ status: 'PENDING', payment: 'FAILED' });
    await pay(booking, '0722000111');
    await tell('payment.paid');
    expect(await read(booking)).toMatchObject({ status: 'CONFIRMED', payment: 'PAID' });
    expect(t.bank.asked.map((p) => p.phone)).toEqual(['+250788123456', '+250722000111']);
  });

  it('takes no money for a booking that needs none, that is over, or that is somebody else\'s', async () => {
    const booking = await paidBooking();
    expect((await pay(booking)).body).toMatchObject({ code: 'ILLEGAL_TRANSITION' });
    expect((await pay({ ...booking, manageToken: 'x'.repeat(43) })).status).toBe(404);
    expect((await pay(booking, '12')).status).toBe(400);
    expect(t.bank.asked).toHaveLength(1);
  });

  it('does not let one phone ring all day', async () => {
    const booking = await book();
    const answers: number[] = [];
    for (let i = 0; i < 6; i++) {
      answers.push((await pay(booking)).status);
      await tell('payment.failed');
    }
    expect(answers).toEqual([202, 202, 202, 202, 202, 429]);
  });
});

describe('a webhook', () => {
  it('counts once, however often and however many at a time it comes', async () => {
    const booking = await book();
    await pay(booking);
    const id = 'evt_same';
    const all = await Promise.all(Array.from({ length: 5 }, () => tell('payment.paid', { id })));
    // Told twice about one payment with two ids: also once.
    all.push(await tell('payment.paid'));
    expect(all.map((r) => r.status)).toEqual([204, 204, 204, 204, 204, 204]);
    expect(await ledger()).toEqual([10_000]);
    expect(await t.prisma.job.count({ where: { kind: 'BOOKING_CONFIRMED' } })).toBe(1);
  });

  it('is refused when it is unsigned, altered, old or signed by another', async () => {
    const booking = await book();
    await pay(booking);
    const before = now;
    const answers = [
      await tell('payment.paid', {}, { secret: 'guess' }),
      await tell('payment.paid', {}, { body: '{"type":"payment.failed"}' }),
      await tell('payment.paid', {}, { time: before - 301_000 }),
      await tell('payment.paid', {}, { time: before + 301_000 }),
      await t.call('POST', '/webhooks/mobile-money', { body: { type: 'payment.paid' } }),
      await t.call('POST', '/webhooks/mobile-money', { body: {}, headers: { 'x-signature': `t=1,v1=${'0'.repeat(63)}` } }),
    ];
    expect(answers.map((r) => [r.status, r.body.code])).toEqual(Array(6).fill([401, 'BAD_SIGNATURE']));
    expect(await read(booking)).toMatchObject({ status: 'PENDING', payment: 'STARTED' });
  });

  it('is signed over the bytes as they came, not over what they mean', async () => {
    const booking = await book();
    await pay(booking);
    const { reference, amount } = t.bank.asked[0]!;
    // Spaces, another order, 10000.0: parsed and written again, not one of these bytes survives.
    const raw = `{ "type":"payment.paid",\n "amount": ${amount}.0, "currency":"RWF", "reference":"${reference}", "id":"evt_odd" }`;
    const send = (body: string) => fetch(`${t.url}/webhooks/mobile-money`, { method: 'POST', body, headers: { 'content-type': 'application/json', 'x-signature': signWebhook(secret, body, new Date(now)) } });
    expect((await send(raw)).status).toBe(204);
    expect(await read(booking)).toMatchObject({ status: 'CONFIRMED' });
    expect((await send('{"type":')).status).toBe(400);
    expect((await send('{"type":"payment.paid"}')).status).toBe(400);
  });

  it('may come in the wrong order: money that arrived has the last word', async () => {
    const booking = await book();
    await pay(booking);
    await tell('payment.failed');
    await tell('payment.paid');
    await tell('payment.failed');
    expect(await read(booking)).toMatchObject({ status: 'CONFIRMED', payment: 'PAID' });
    expect(await ledger()).toEqual([10_000]);
  });

  it('changes nothing with another amount, another currency or an unknown payment', async () => {
    const booking = await book();
    await pay(booking);
    const answers = [await tell('payment.paid', { amount: 100 }), await tell('payment.paid', { currency: 'USD' })];
    answers.push(await tell('payment.paid', { reference: `${await idOf('studio-nyota')}.${randomUUID()}` }));
    // The right payment behind the wrong business: the wall hides it.
    const [, id] = t.bank.asked[0]!.reference.split('.');
    answers.push(await tell('payment.paid', { reference: `${await idOf('ineza-clinic')}.${id}` }));
    // Heard and logged: an error would only make the provider send it again.
    expect(answers.map((r) => r.status)).toEqual([204, 204, 204, 204]);
    expect(await read(booking)).toMatchObject({ status: 'PENDING', payment: 'STARTED' });
    expect(await ledger()).toEqual([]);
  });

  it('that never came is asked for', async () => {
    const booking = await book();
    t.bank.broken = true;
    expect((await pay(booking)).body).toMatchObject({ payment: 'STARTED' });
    at(now + 3 * 60_000);
    await jobs.runDue();
    expect(await read(booking)).toMatchObject({ payment: 'STARTED' });
    t.bank.says = 'PAID';
    at(now + 60_000);
    await jobs.runDue();
    expect(await read(booking)).toMatchObject({ status: 'CONFIRMED', payment: 'PAID' });
    // And when it comes after all, it is old news.
    await tell('payment.paid');
    expect(await ledger()).toEqual([10_000]);
  });

  it('about a payment the provider never heard of lets the customer try again', async () => {
    const booking = await book();
    t.bank.broken = true;
    await pay(booking);
    t.bank.says = 'UNKNOWN';
    at(now + 3 * 60_000);
    await jobs.runDue();
    expect(await read(booking)).toMatchObject({ status: 'PENDING', payment: 'FAILED' });
  });
});

describe('giving it back', () => {
  it('when the customer cancels a day before or earlier', async () => {
    const booking = await paidBooking();
    at('2027-01-06T10:00:00+02:00');
    expect((await on(booking, 'POST', '/cancel')).body).toMatchObject({ status: 'CANCELLED', payment: 'REFUNDING' });
    await jobs.runDue();
    expect(t.bank.refunds).toEqual([t.bank.asked[0]!.reference]);
    expect(await ledger()).toEqual([10_000]);
    await tell('refund.done');
    await tell('refund.done');
    expect(await read(booking)).toMatchObject({ payment: 'REFUNDED' });
    expect(await ledger()).toEqual([10_000, -10_000]);
  });

  it('not when they cancel later', async () => {
    const booking = await paidBooking();
    at('2027-01-06T10:00:01+02:00');
    expect((await on(booking, 'POST', '/cancel')).body).toMatchObject({ status: 'CANCELLED', payment: 'PAID' });
    expect(await t.prisma.job.count({ where: { kind: 'PAYMENT_REFUND' } })).toBe(0);
  });

  it('always when the business cancels', async () => {
    const booking = await paidBooking();
    at('2027-01-07T09:59:00+02:00');
    const { id } = await t.prisma.booking.findFirstOrThrow({ where: { reference: booking.reference } });
    const res = await t.call('PATCH', `/staff/studio-nyota/bookings/${id}`, { headers: await t.signIn('keza@nyota.example'), body: { status: 'CANCELLED' } });
    expect(res.body).toMatchObject({ status: 'CANCELLED', payment: 'REFUNDING' });
  });

  it('asks until it is done, and needs no webhook for that', async () => {
    const booking = await paidBooking();
    await on(booking, 'POST', '/cancel');
    await jobs.runDue();
    t.bank.refundSays = 'DONE';
    at(now + 60_000);
    await jobs.runDue();
    expect(await read(booking)).toMatchObject({ payment: 'REFUNDED' });
    await tell('refund.done');
    expect(await ledger()).toEqual([10_000, -10_000]);
  });

  it('when the money comes after the time was given to somebody else', async () => {
    const late = await book();
    await pay(late);
    at(now + 31 * 60_000);
    const next = await book();
    await tell('payment.paid');
    expect(await read(late)).toMatchObject({ status: 'CANCELLED', payment: 'REFUNDING' });
    expect(await read(next)).toMatchObject({ status: 'PENDING', payment: null });
  });

  it('keeps the time for money that comes late when nobody else wanted it', async () => {
    const late = await book();
    await pay(late);
    at(now + 31 * 60_000);
    await tell('payment.paid');
    expect(await read(late)).toMatchObject({ status: 'CONFIRMED', payment: 'PAID' });
  });

  it('one of two, when a "failed" payment arrived after all', async () => {
    const booking = await book();
    await pay(booking);
    const first = t.bank.asked[0]!.reference;
    await tell('payment.failed');
    await pay(booking);
    await tell('payment.paid');
    await tell('payment.paid', { reference: first });
    await jobs.runDue();
    expect(t.bank.refunds).toEqual([first]);
    expect(await ledger()).toEqual([10_000, 10_000]);
    expect(await read(booking)).toMatchObject({ status: 'CONFIRMED', payment: 'PAID' });
    // Cancelled now, only the other one is still to be given back.
    await on(booking, 'POST', '/cancel');
    await jobs.runDue();
    expect(new Set(t.bank.refunds).size).toBe(2);
  });

  it('settles a cancel and a payment at the same moment, whoever is first', async () => {
    for (let i = 0; i < 5; i++) {
      const booking = await book();
      // Another phone each time: this is not about the limit.
      await pay(booking, `+25078810000${i}`);
      const [cancelled, told] = await Promise.all([on(booking, 'POST', '/cancel'), tell('payment.paid')]);
      expect(told.status).toBe(204);
      if (cancelled.status !== 200) expect(cancelled.body).toMatchObject({ code: 'ILLEGAL_TRANSITION' });
      expect(await read(booking)).toMatchObject(cancelled.status === 200 ? { status: 'CANCELLED', payment: 'REFUNDING' } : { status: 'CONFIRMED', payment: 'PAID' });
      if (cancelled.status !== 200) await on(booking, 'POST', '/cancel');
    }
  });
});

it('keeps a ledger that only grows', async () => {
  await paidBooking();
  const nyota = await idOf('studio-nyota');
  const refused = (work: (tx: Prisma.TransactionClient) => Promise<unknown>) => t.api.forTenant(nyota, work).then(() => 'done', pgCode);
  expect(await refused((tx) => tx.ledgerEntry.updateMany({ data: { amount: 1 } }))).toBe('42501');
  expect(await refused((tx) => tx.ledgerEntry.deleteMany())).toBe('42501');
  expect(await t.api.forTenant(nyota, (tx) => tx.ledgerEntry.count())).toBe(1);
  expect(await t.api.forTenant(await idOf('ineza-clinic'), (tx) => tx.ledgerEntry.count())).toBe(0);
});

it('the practice provider tells everything twice, signed, and refuses numbers that end in 00', async () => {
  const seen: { type: string; id: string; genuine: boolean }[] = [];
  const server = createServer((req, res) => {
    const parts: Buffer[] = [];
    req.on('data', (part: Buffer) => parts.push(part));
    req.on('end', () => {
      const body = Buffer.concat(parts);
      seen.push({ ...JSON.parse(body.toString()), genuine: verifyWebhook('s', body, req.headers['x-signature'] as string, new Date()) });
      res.end();
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const provider = new PracticeMobileMoney(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, 's', 1);
  const amount = { amount: 100, currency: 'RWF' as const };
  await provider.request({ reference: 'a', phone: '+250788123456', ...amount });
  await provider.request({ reference: 'b', phone: '+250788123400', ...amount });
  expect(await provider.status('a')).toBe('WAITING');
  await expect.poll(() => seen.length).toBe(4);
  expect([await provider.status('a'), await provider.status('b'), await provider.status('c')]).toEqual(['PAID', 'FAILED', 'UNKNOWN']);
  expect([await provider.refund('a', amount), await provider.refund('a', amount)]).toEqual(['WAITING', 'DONE']);
  await expect.poll(() => seen.length).toBe(6);
  expect(seen.map((s) => s.type).sort()).toEqual(['payment.failed', 'payment.failed', 'payment.paid', 'payment.paid', 'refund.done', 'refund.done']);
  expect(seen.every((s) => s.genuine)).toBe(true);
  expect(new Set(seen.map((s) => s.id)).size).toBe(3);
  server.close();
});
