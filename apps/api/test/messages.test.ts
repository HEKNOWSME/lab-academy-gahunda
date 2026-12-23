/** @module-tag lab20 */
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Business } from '@gahunda/contract';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { JobsService } from '../src/jobs/jobs.service.js';
import { ResendMailer } from '../src/messages/mailer.js';
import { createTestApp, MONDAY, type TestApp } from './app.js';

let t: TestApp;
let jobs: JobsService;
let clinic: Business;
beforeAll(async () => {
  t = await createTestApp();
  jobs = t.app.get(JobsService);
});
afterAll(() => t.close());
beforeEach(async () => {
  t.at(MONDAY);
  await t.reset();
  clinic = await t.business('ineza-clinic');
});

const THURSDAY = '2027-01-07T10:00:00+02:00';
async function book(over: object = {}, business = clinic) {
  const res = await t.call('POST', `/businesses/${business.slug}/bookings`, {
    headers: { 'idempotency-key': randomUUID() },
    body: { customerName: 'Aline', customerPhone: '+250788123456', customerEmail: 'aline@example.com', serviceId: business.services[0]!.id, startsAt: THURSDAY, ...over },
  });
  expect(res.status).toBe(201);
  return res.body as { reference: string; manageToken: string };
}
const cancel = (b: { reference: string; manageToken: string }) => t.call('POST', `/businesses/ineza-clinic/bookings/${b.reference}/cancel`, { headers: { 'x-manage-token': b.manageToken } });
const subjects = () => t.post.mails.map((m) => m.subject);

describe('messages about a booking', () => {
  it('confirms at once and reminds a day before, in the time of the business', async () => {
    const booking = await book();
    expect(await jobs.runDue()).toBe(1);
    expect(subjects()).toEqual(['Booked: Ineza Clinic, Thursday 7 January at 10:00']);
    expect(t.post.mails[0]).toMatchObject({ to: 'aline@example.com' });
    expect(t.post.mails[0]!.text).toContain(`http://web.test/ineza-clinic/booking/${booking.reference}/open?key=${booking.manageToken}`);
    t.at('2027-01-06T07:59:59Z');
    expect(await jobs.runDue()).toBe(0);
    t.at('2027-01-06T08:00:00Z');
    await jobs.runDue();
    expect(subjects()[1]).toBe('Reminder: Ineza Clinic, Thursday 7 January at 10:00');
    t.at('2027-02-01T00:00:00Z');
    expect(await jobs.runDue()).toBe(0);
  });

  it('sends no reminder for a visit within a day: the confirmation is enough', async () => {
    await book({ startsAt: '2027-01-04T15:00:00+02:00' });
    expect((await t.prisma.job.findMany()).map((j) => j.kind)).toEqual(['BOOKING_CONFIRMED']);
  });

  it('never reminds somebody of a visit they cancelled', async () => {
    const booking = await book();
    await jobs.runDue();
    expect((await cancel(booking)).status).toBe(200);
    await jobs.runDue();
    t.at('2027-01-06T08:00:00Z');
    expect(await jobs.runDue()).toBe(1);
    expect(subjects().map((s) => s.split(':')[0])).toEqual(['Booked', 'Cancelled']);
  });

  it('says only what is still true when the mail service was down for an hour', async () => {
    t.post.broken = true;
    const booking = await book();
    await jobs.runDue();
    await cancel(booking);
    t.post.broken = false;
    t.at(MONDAY.getTime() + 3_600_000);
    await jobs.runDue();
    // Not "You are booked", an hour after they cancelled.
    expect(subjects().map((s) => s.split(':')[0])).toEqual(['Cancelled']);
  });

  it('asks nothing of people without an email, and refuses a wrong one', async () => {
    await book({ customerEmail: '' });
    expect(await t.prisma.job.count()).toBe(0);
    const res = await t.call('POST', '/businesses/ineza-clinic/bookings', { headers: { 'idempotency-key': randomUUID() }, body: { customerName: 'A', customerPhone: '+250788123456', customerEmail: 'aline@', serviceId: clinic.services[0]!.id, startsAt: THURSDAY } });
    expect(res.body.errors).toEqual([{ path: 'customerEmail', message: 'Write it like name@example.com, or leave it empty' }]);
  });

  it('waits for the deposit before it says "booked"', async () => {
    const studio = await t.business('studio-nyota');
    const { reference } = await book({ serviceId: studio.services.find((s) => s.deposit)!.id }, studio);
    expect(await t.prisma.job.count()).toBe(0);
    const { id } = await t.prisma.booking.findFirstOrThrow({ where: { reference } });
    await t.call('PATCH', `/staff/studio-nyota/bookings/${id}`, { headers: await t.signIn('keza@nyota.example'), body: { status: 'CONFIRMED' } });
    await jobs.runDue();
    expect(subjects()).toEqual(['Booked: Studio Nyota, Thursday 7 January at 10:00']);
  });
});

describe('the worker', () => {
  it('sends each mail once, with five workers at once', async () => {
    for (const hour of ['08', '09', '10', '11', '14', '15']) await book({ startsAt: `2027-01-07T${hour}:00:00+02:00` });
    const counts = await Promise.all(Array.from({ length: 5 }, () => jobs.runDue()));
    expect(counts.reduce((a, b) => a + b)).toBe(6);
    expect(new Set(t.post.mails.map((m) => m.id)).size).toBe(6);
    expect(t.post.mails).toHaveLength(6);
  });

  it('tries again later, with the same id, and stops after eight tries', async () => {
    t.post.broken = true;
    await book();
    const { id } = await t.prisma.job.findFirstOrThrow({ where: { kind: 'BOOKING_CONFIRMED' } });
    let time = MONDAY.getTime();
    const waits: number[] = [];
    for (let i = 0; i < 8; i++) {
      expect(await jobs.runDue()).toBe(1);
      const job = await t.prisma.job.findUniqueOrThrow({ where: { id } });
      waits.push((job.runAt.getTime() - time) / 60_000);
      t.at((time = job.runAt.getTime()));
    }
    expect(waits).toEqual([1, 2, 4, 8, 16, 32, 64, 128]);
    t.post.broken = false;
    expect(await jobs.runDue()).toBe(0);
    expect(await t.prisma.job.findUniqueOrThrow({ where: { id } })).toMatchObject({ attempts: 8, doneAt: null, lastError: 'The mail service answered 503' });
  });

  it('finds the job of a worker that died in the middle', async () => {
    await book();
    // Claimed, and then nothing: the server was switched off.
    await t.api.$queryRaw`SELECT * FROM claim_jobs(${MONDAY}::timestamptz, 10::int, '2 minutes'::interval, 8::int)`;
    expect(await jobs.runDue()).toBe(0);
    t.at(MONDAY.getTime() + 120_000);
    expect(await jobs.runDue()).toBe(1);
    expect(subjects()).toHaveLength(1);
  });

  it('gets ids through its one door in the wall, and nothing else', async () => {
    await book();
    expect(await t.api.job.count()).toBe(0);
    const [job] = await t.api.$queryRaw<object[]>`SELECT * FROM claim_jobs(${MONDAY}::timestamptz, 1::int, '1 minute'::interval, 8::int)`;
    expect(Object.keys(job!).sort()).toEqual(['attempts', 'booking_id', 'business_id', 'id', 'kind', 'subject_id']);
    const [allowed] = await t.prisma.$queryRaw<{ everybody: boolean }[]>`SELECT has_function_privilege('public', 'claim_jobs(timestamptz, integer, interval, integer)', 'EXECUTE') AS everybody`;
    expect(allowed!.everybody).toBe(false);
  });

  it('keeps no job of a booking that was refused', async () => {
    await book({ startsAt: THURSDAY });
    const jobsBefore = await t.prisma.job.count();
    const res = await t.call('POST', '/businesses/ineza-clinic/bookings', { headers: { 'idempotency-key': randomUUID() }, body: { customerName: 'B', customerPhone: '+250788123456', customerEmail: 'b@example.com', serviceId: clinic.services[0]!.id, startsAt: THURSDAY } });
    expect([res.status, await t.prisma.job.count()]).toEqual([409, jobsBefore]);
  });
});

it('talks to the mail service as it asks, and keeps the address out of an error', async () => {
  const seen: { headers: Record<string, unknown>; body: string }[] = [];
  const server = createServer((req, res) => {
    let body = '';
    req.on('data', (part) => (body += part));
    req.on('end', () => {
      seen.push({ headers: req.headers, body });
      res.statusCode = seen.length === 1 ? 200 : 422;
      res.end('{"message":"aline@example.com is refused"}');
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const mailer = new ResendMailer('key', 'Gahunda <hello@gahunda.example>', `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  const mail = { id: 'job-1', to: 'aline@example.com', subject: 'Hello', text: 'Text' };
  await mailer.send(mail);
  expect(seen[0]!.headers).toMatchObject({ authorization: 'Bearer key', 'idempotency-key': 'job-1' });
  expect(JSON.parse(seen[0]!.body)).toEqual({ from: 'Gahunda <hello@gahunda.example>', to: ['aline@example.com'], subject: 'Hello', text: 'Text' });
  await expect(mailer.send(mail)).rejects.toThrow(/^The mail service answered 422$/);
  server.close();
});
