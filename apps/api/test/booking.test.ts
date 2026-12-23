import { randomUUID } from 'node:crypto';
import { AvailabilitySchema, BookingCreatedSchema, BusinessSchema, ProblemSchema, type Business } from '@gahunda/contract';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DEADLOCK, EXCLUSION_VIOLATION, pgCode } from '../src/prisma/db-errors.js';
import { createTestApp, MONDAY, type Answer, type TestApp } from './app.js';

let t: TestApp;
let pitches: Business;
let clinic: Business;
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(() => t.close());
beforeEach(async () => {
  t.at(MONDAY);
  await t.reset();
  pitches = await t.business('remera-five');
  clinic = await t.business('ineza-clinic');
});

const NINE = '2027-01-05T09:00:00+02:00';
const person = { customerName: 'Aline', customerPhone: '0788 123 456' };
const book = (business: Business, body: object = {}, key: string = randomUUID()): Promise<Answer> =>
  t.call('POST', `/businesses/${business.slug}/bookings`, { headers: { 'idempotency-key': key }, body: { ...person, serviceId: business.services[0]!.id, startsAt: NINE, ...body } });
const count = (answers: Answer[], status: number) => answers.filter((a) => a.status === status).length;

describe('a public page', () => {
  it('shows what the contract promises, and nothing else', { tags: ['lab9'] }, async () => {
    expect(BusinessSchema.strict().parse(clinic).services.map((s) => s.name)).toEqual(['Consultation', 'Vaccination']);
    expect((await t.call('GET', '/businesses/nobody')).status).toBe(404);
  });

  it('offers the free starts of a day, and takes back a booked one', { tags: ['lab13'] }, async () => {
    const vaccination = clinic.services.find((s) => s.name === 'Vaccination')!;
    const path = `/businesses/ineza-clinic/availability?service=${vaccination.id}&day=2027-01-05`;
    const before = AvailabilitySchema.parse((await t.call('GET', path)).body);
    // 8 to 12 and 13 to 17, every half hour, with two people who can do it.
    expect(before.slots).toHaveLength(16);
    expect(before.slots[0]).toMatchObject({ startsAt: '2027-01-05T06:00:00.000Z', resourceIds: [expect.any(String), expect.any(String)] });
    for (let i = 0; i < 2; i++) expect((await book(clinic, { serviceId: vaccination.id })).status).toBe(201);
    const after = AvailabilitySchema.parse((await t.call('GET', path)).body);
    expect(after.slots).toHaveLength(15);
    expect(after.slots.some((s) => s.startsAt === '2027-01-05T07:00:00.000Z')).toBe(false);
  });
});

describe('booking', { tags: ['lab14'] }, () => {
  it('answers with a reference and a token that opens it', async () => {
    const res = await book(pitches);
    expect(res.status).toBe(201);
    const { reference, manageToken, status, price } = BookingCreatedSchema.parse(res.body);
    expect({ status, price }).toEqual({ status: 'CONFIRMED', price: { amount: 25_000, currency: 'RWF' } });
    const path = `/businesses/remera-five/bookings/${reference}`;
    expect((await t.call('GET', path, { headers: { 'x-manage-token': manageToken } })).body.reference).toBe(reference);
    expect((await t.call('GET', path, { headers: { 'x-manage-token': 'x' } })).status).toBe(404);
    expect((await t.call('GET', path)).status).toBe(404);
  });

  it('refuses with a code and the fields that are wrong', { tags: ['lab10'] }, async () => {
    const res = await book(pitches, { customerName: '', customerPhone: '12' });
    expect(res.status).toBe(400);
    expect(res.headers.get('content-type')).toContain('application/problem+json');
    const problem = ProblemSchema.parse(res.body);
    expect(problem.code).toBe('VALIDATION');
    expect(problem.errors?.map((e) => e.path)).toEqual(['customerName', 'customerPhone']);
    expect(problem.requestId).toBe(res.headers.get('x-request-id'));
    expect((await t.call('POST', '/businesses/remera-five/bookings', { body: {} })).status).toBe(400);
  });

  it.each([
    ['before opening', '2027-01-05T05:00:00+02:00'],
    ['off the grid', '2027-01-05T09:10:00+02:00'],
    ['in the past', '2027-01-03T09:00:00+02:00'],
  ])('refuses a time %s', async (_, startsAt) => {
    const res = await book(pitches, { startsAt });
    expect([res.status, res.body.code]).toEqual([422, 'SLOT_UNAVAILABLE']);
  });

  it('refuses a service of another business', async () => {
    expect((await book(pitches, { serviceId: clinic.services[0]!.id })).status).toBe(404);
  });

  it('gives one slot to one of 50 people who want it at once', async () => {
    const resourceId = pitches.resources[0]!.id;
    const answers = await Promise.all(Array.from({ length: 50 }, () => book(pitches, { resourceId })));
    expect([count(answers, 201), count(answers, 409)]).toEqual([1, 49]);
    expect(answers.find((a) => a.status === 409)!.body.code).toBe('SLOT_TAKEN');
    expect(await t.prisma.booking.count()).toBe(1);
  });

  it('gives two pitches to two of them when any will do', async () => {
    const answers = await Promise.all(Array.from({ length: 20 }, () => book(pitches)));
    expect([count(answers, 201), count(answers, 409)]).toEqual([2, 18]);
  });

  it('turns nobody away while a pitch is free: two people, two pitches', async () => {
    // Without the lock both see two free pitches, choose the same one, and one is refused for nothing.
    for (const hour of ['10', '11', '12', '13', '14']) {
      const startsAt = `2027-01-05T${hour}:00:00+02:00`;
      const answers = await Promise.all([book(pitches, { startsAt }), book(pitches, { startsAt })]);
      expect(answers.map((a) => a.status)).toEqual([201, 201]);
    }
  });

  it('makes one booking of a request sent ten times at once', async () => {
    const answers = await Promise.all(Array.from({ length: 10 }, () => book(pitches, {}, 'the-same-key')));
    expect(count(answers, 201)).toBe(10);
    expect(new Set(answers.map((a) => a.body.reference)).size).toBe(1);
    expect(new Set(answers.map((a) => a.body.manageToken)).size).toBe(1);
    expect(await t.prisma.booking.count()).toBe(1);
    const other = await book(pitches, { customerName: 'Eric' }, 'the-same-key');
    expect([other.status, other.body.code]).toEqual([422, 'IDEMPOTENCY_MISMATCH']);
  });

  it('leaves the key free when the booking was refused', async () => {
    expect((await book(pitches, { startsAt: '2027-01-05T05:00:00+02:00' }, 'try-again-key')).status).toBe(422);
    expect((await book(pitches, {}, 'try-again-key')).status).toBe(201);
  });

  it('frees the slot when the customer cancels, once and for all', async () => {
    const resourceId = pitches.resources[0]!.id;
    const { reference, manageToken } = (await book(pitches, { resourceId })).body;
    const cancel = () => t.call('POST', `/businesses/remera-five/bookings/${reference}/cancel`, { headers: { 'x-manage-token': manageToken } });
    expect((await cancel()).body.status).toBe('CANCELLED');
    expect((await cancel()).status).toBe(200);
    expect((await book(pitches, { resourceId })).status).toBe(201);
  });
});

describe('the database defends itself', { tags: ['lab12'] }, () => {
  const row = async (over: object = {}) => {
    const { id: businessId } = await t.prisma.business.findUniqueOrThrow({ where: { slug: 'remera-five' } });
    return {
      businessId,
      reference: Math.random().toString(36).slice(2, 8).toUpperCase().padEnd(6, 'X'),
      serviceId: pitches.services[0]!.id,
      resourceId: pitches.resources[0]!.id,
      status: 'CONFIRMED' as const,
      startsAt: new Date('2027-01-05T07:00:00Z'),
      endsAt: new Date('2027-01-05T08:00:00Z'),
      priceAmount: 1,
      customerName: 'x',
      customerPhone: '+250788123456',
      ...over,
    };
  };

  it('against an overlap that no code checked, but not a booking that follows', async () => {
    await t.prisma.booking.create({ data: await row() });
    const error = await t.prisma.booking.create({ data: await row({ startsAt: new Date('2027-01-05T07:59:00Z'), endsAt: new Date('2027-01-05T09:00:00Z') }) }).catch((e: unknown) => e);
    expect(pgCode(error)).toBe(EXCLUSION_VIOLATION);
    await t.prisma.booking.create({ data: await row({ startsAt: new Date('2027-01-05T08:00:00Z'), endsAt: new Date('2027-01-05T09:00:00Z') }) });
  });

  it('against a booking on another business\'s resource, and one that ends before it starts', async () => {
    await expect(t.prisma.booking.create({ data: await row({ resourceId: clinic.resources[0]!.id }) })).rejects.toThrow();
    await expect(t.prisma.booking.create({ data: await row({ endsAt: new Date('2027-01-05T06:00:00Z') }) })).rejects.toThrow();
  });

  it('even when inserts race without a lock, though one may end in a deadlock', async () => {
    // Three, not fifty: a deadlock costs a second or more each time (bench/race.mjs).
    const data = await Promise.all(Array.from({ length: 3 }, () => row()));
    const results = await Promise.allSettled(data.map((d) => t.prisma.$transaction((tx) => tx.booking.create({ data: d }))));
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const codes = results.flatMap((r) => (r.status === 'rejected' ? [pgCode(r.reason)] : []));
    expect(codes.every((c) => c === EXCLUSION_VIOLATION || c === DEADLOCK)).toBe(true);
  });
});
