import { randomUUID } from 'node:crypto';
import { BoardSchema, TicketSchema, type Board, type Business, type Ticket } from '@gahunda/contract';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { LiveUpdates } from '../src/queue/live-updates.js';
import { createTestApp, MONDAY, type TestApp } from './app.js';

let t: TestApp;
let clinic: Business;
let staff: { cookie: string };
beforeAll(async () => {
  t = await createTestApp();
});
afterAll(() => t.close());
beforeEach(async () => {
  t.at(MONDAY);
  await t.reset();
  clinic = await t.business('ineza-clinic');
  staff = await t.signIn('diane@ineza.example');
});

const service = (name: string) => clinic.services.find((s) => s.name === name)!.id;
const room = (name: string) => clinic.resources.find((r) => r.name === name)!.id;
const walkIn = async (name: string, what = 'Vaccination'): Promise<Ticket> => TicketSchema.parse((await t.call('POST', '/staff/ineza-clinic/queue', { headers: staff, body: { name, serviceId: service(what) } })).body);
const next = (who: string) => t.call('POST', '/staff/ineza-clinic/queue/call', { headers: staff, body: { resourceId: room(who) } });
const close = (id: string, status: string) => t.call('PATCH', `/staff/ineza-clinic/queue/${id}`, { headers: staff, body: { status } });
const board = async (): Promise<Board> => BoardSchema.strict().parse((await t.call('GET', '/businesses/ineza-clinic/queue')).body);
/** Books, and comes in. */
async function arrive(startsAt: string, comesAt?: string, what = 'Consultation'): Promise<string> {
  const { reference } = (await t.call('POST', '/businesses/ineza-clinic/bookings', { headers: { 'idempotency-key': randomUUID() }, body: { customerName: 'Aline', customerPhone: '+250788123456', serviceId: service(what), startsAt } })).body;
  const { id } = await t.prisma.booking.findFirstOrThrow({ where: { reference } });
  if (comesAt) t.at(comesAt);
  expect((await t.call('PATCH', `/staff/ineza-clinic/bookings/${id}`, { headers: staff, body: { status: 'ARRIVED' } })).status).toBe(200);
  return id;
}

describe('the queue', { tags: ['lab20'] }, () => {
  it('gives twenty people at once twenty numbers, from 1, and starts again tomorrow', async () => {
    const tickets = await Promise.all(Array.from({ length: 20 }, (_, i) => walkIn(`Person ${i}`)));
    expect(tickets.map((x) => x.number).sort((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    t.at('2027-01-04T22:30:00Z'); // Half past midnight in Kigali.
    staff = await t.signIn('diane@ineza.example');
    expect((await walkIn('Early bird')).number).toBe(1);
    expect(await board()).toMatchObject({ day: '2027-01-05', waiting: [1] });
  });

  it('keeps the turn of a booking before walk-ins who came earlier, and shows no names', async () => {
    // Booked for 10:00, the walk-in comes at 10:05, and the booking comes late, at 10:10.
    t.at('2027-01-04T08:05:00Z');
    await walkIn('Claude', 'Consultation');
    t.at(MONDAY);
    const booking = await arrive('2027-01-04T10:00:00+02:00', '2027-01-04T08:10:00Z');
    expect((await board()).waiting).toEqual([2, 1]);
    const called = TicketSchema.parse((await next('Dr Eric')).body);
    expect(called).toMatchObject({ number: 2, name: 'Aline', place: 'Dr Eric', bookedFor: '2027-01-04T08:00:00.000Z' });
    expect(await board()).toEqual({ day: '2027-01-04', called: [{ number: 2, place: 'Dr Eric' }], waiting: [1] });
    expect((await close(called.id, 'DONE')).body.status).toBe('DONE');
    expect((await t.prisma.booking.findUniqueOrThrow({ where: { id: booking } })).status).toBe('DONE');
    expect(await board()).toMatchObject({ called: [], waiting: [1] });
  });

  it('calls one person for a button pressed five times', async () => {
    for (const name of ['A', 'B', 'C']) await walkIn(name);
    const answers = await Promise.all(Array.from({ length: 5 }, () => next('Nurse Diane')));
    expect(answers.filter((a) => a.status === 200)).toHaveLength(1);
    expect(answers.filter((a) => a.body.code === 'ROOM_BUSY')).toHaveLength(4);
    expect(await board()).toMatchObject({ called: [{ number: 1 }], waiting: [2, 3] });
  });

  it('gives two rooms two people when both call at once', async () => {
    for (let round = 0; round < 5; round++) {
      await walkIn('A');
      await walkIn('B');
      const answers = await Promise.all([next('Nurse Diane'), next('Dr Eric')]);
      expect(answers.map((a) => a.status)).toEqual([200, 200]);
      expect(new Set(answers.map((a) => a.body.number)).size).toBe(2);
      for (const a of answers) await close(a.body.id, 'DONE');
    }
  });

  it('does not wait for a room that is still busy choosing', async () => {
    await walkIn('A');
    const { id } = (await t.prisma.queueTicket.findFirstOrThrow({ select: { id: true } }));
    await walkIn('B');
    await t.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM queue_tickets WHERE id = ${id}::uuid FOR UPDATE`;
      expect((await next('Dr Eric')).body.name).toBe('B');
    });
  });

  it('calls only people the room can help, and says when there are none', async () => {
    await walkIn('Claude', 'Consultation');
    const nurse = await next('Nurse Diane');
    expect([nurse.status, nurse.body.code]).toEqual([409, 'QUEUE_EMPTY']);
    expect((await next('Dr Eric')).body.name).toBe('Claude');
  });

  it('closes a visit once, and only after it began', async () => {
    const { id } = await walkIn('A');
    expect((await close(id, 'DONE')).body.code).toBe('ILLEGAL_TRANSITION');
    expect((await close(id, 'LEFT')).body.status).toBe('LEFT');
    expect((await next('Dr Eric')).body.code).toBe('QUEUE_EMPTY');
    expect((await close(id, 'DONE')).status).toBe(409);
  });

  it('follows a visit that is finished from the list of the day', async () => {
    const id = await arrive('2027-01-04T10:00:00+02:00');
    expect((await board()).waiting).toEqual([1]);
    await t.call('PATCH', `/staff/ineza-clinic/bookings/${id}`, { headers: staff, body: { status: 'DONE' } });
    expect((await board()).waiting).toEqual([]);
  });

  it('is only where there is a waiting room, and never another one\'s', async () => {
    expect((await t.call('GET', '/businesses/remera-five/queue')).status).toBe(404);
    expect((await t.call('GET', '/businesses/remera-five/queue/live')).status).toBe(404);
    const { id } = await walkIn('A');
    const patrick = await t.signIn('patrick@remera.example');
    expect((await t.call('PATCH', `/staff/ineza-clinic/queue/${id}`, { headers: patrick, body: { status: 'LEFT' } })).status).toBe(403);
    expect((await t.call('PATCH', `/staff/remera-five/queue/${id}`, { headers: patrick, body: { status: 'LEFT' } })).status).toBe(404);
  });
});

describe('the live board', { tags: ['lab20'] }, () => {
  /** A screen: collects the boards it is sent. */
  async function screen() {
    const stop = new AbortController();
    const res = await fetch(`${t.url}/businesses/ineza-clinic/queue/live`, { signal: stop.signal });
    expect([res.status, res.headers.get('content-type')]).toEqual([200, 'text/event-stream']);
    const boards: Board[] = [];
    const reading = (async () => {
      let text = '';
      for await (const part of res.body!.pipeThrough(new TextDecoderStream())) {
        text += part;
        for (let end; (end = text.indexOf('\n\n')) >= 0; text = text.slice(end + 2)) {
          const data = text.slice(0, end).split('\n').filter((l) => l.startsWith('data: ')).map((l) => l.slice(6)).join('\n');
          if (data) boards.push(BoardSchema.strict().parse(JSON.parse(data)));
        }
      }
    })().catch(() => undefined);
    return { boards, waiting: () => boards.at(-1)?.waiting, leave: async () => (stop.abort(), reading), reading };
  }

  it('shows the queue at once, then every change, on every screen', async () => {
    await walkIn('A');
    const [tv, phone] = [await screen(), await screen()];
    await expect.poll(tv.waiting).toEqual([1]);
    await expect.poll(phone.waiting).toEqual([1]);
    await walkIn('B');
    await expect.poll(tv.waiting).toEqual([1, 2]);
    await next('Dr Eric');
    await expect.poll(() => tv.boards.at(-1)).toMatchObject({ called: [{ number: 1, place: 'Dr Eric' }], waiting: [2] });
    await expect.poll(() => phone.boards.at(-1)).toEqual(tv.boards.at(-1));
    await phone.leave();
    await walkIn('C');
    await expect.poll(tv.waiting).toEqual([2, 3]);
    await tv.leave();
  });

  it('hears a change made by another server, and says nothing about another business', async () => {
    const tv = await screen();
    await expect.poll(tv.waiting).toEqual([]);
    const { id: businessId } = await t.prisma.business.findUniqueOrThrow({ where: { slug: 'remera-five' } });
    const heard: string[] = [];
    const ears = t.app.get(LiveUpdates).of((await t.prisma.business.findUniqueOrThrow({ where: { slug: 'ineza-clinic' } })).id).subscribe((id) => heard.push(id));
    // Straight into the database, past this app.
    const [pitch] = await t.prisma.service.findMany({ where: { businessId } });
    await t.prisma.queueTicket.create({ data: { businessId, day: new Date('2027-01-04'), number: 1, serviceId: pitch!.id, name: 'x', turnAt: MONDAY } });
    const ineza = await t.prisma.business.findUniqueOrThrow({ where: { slug: 'ineza-clinic' } });
    await t.prisma.queueTicket.create({ data: { businessId: ineza.id, day: new Date('2027-01-04'), number: 9, serviceId: service('Vaccination'), name: 'x', turnAt: MONDAY } });
    await expect.poll(tv.waiting).toEqual([9]);
    expect(heard).toEqual([ineza.id]);
    ears.unsubscribe();
    await tv.leave();
  });

  it('is right again after the database dropped the connection', async () => {
    const tv = await screen();
    await expect.poll(tv.waiting).toEqual([]);
    const [cut] = await t.prisma.$queryRaw<{ n: number }[]>`SELECT count(pg_terminate_backend(pid))::int AS n FROM pg_stat_activity WHERE datname = current_database() AND query = 'LISTEN gahunda_queue'`;
    expect(cut!.n).toBe(1);
    // Nobody hears this one.
    await walkIn('A');
    await expect.poll(tv.waiting, { timeout: 5000 }).toEqual([1]);
    await walkIn('B');
    await expect.poll(tv.waiting).toEqual([1, 2]);
    await tv.leave();
  });
});

describe('when the server stops for a deploy', () => {
  it('ends the open streams at once', { tags: ['lab20'] }, async () => {
    const other = await createTestApp();
    const res = await fetch(`${other.url}/businesses/ineza-clinic/queue/live`);
    const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader();
    let text = '';
    while (!text.includes('data: ')) text += (await reader.read()).value ?? '';
    const start = Date.now();
    await other.close();
    let end = await reader.read();
    while (!end.done) end = await reader.read();
    expect(Date.now() - start).toBeLessThan(2000);
  });

  it('finishes the bookings it has already taken in', { tags: ['lab11'] }, async () => {
    const other = await createTestApp();
    let arrived = 0;
    other.app.getHttpServer().on('request', () => arrived++);
    const taken = ['08', '09', '10', '11'].map((hour) =>
      other.call('POST', '/businesses/ineza-clinic/bookings', { headers: { 'idempotency-key': randomUUID() }, body: { customerName: 'Aline', customerPhone: '+250788123456', serviceId: service('Consultation'), startsAt: `2027-01-05T${hour}:00:00+02:00` } }),
    );
    // Long enough to arrive, too short to be answered: they share one doctor, so they wait for each other.
    await expect.poll(() => arrived, { interval: 1 }).toBe(4);
    await other.close();
    expect((await Promise.all(taken)).map((a) => a.status)).toEqual([201, 201, 201, 201]);
  });
});
