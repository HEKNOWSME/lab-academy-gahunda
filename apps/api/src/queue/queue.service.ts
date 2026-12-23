import { Injectable, type MessageEvent } from '@nestjs/common';
import type { Board, Business, CloseTicket, Ticket, WalkIn } from '@gahunda/contract';
import { dayOf } from '@gahunda/kit';
import { distinctUntilChanged, endWith, ignoreElements, interval, map, merge, shareReplay, startWith, switchMap, takeUntil, throttleTime, type Observable } from 'rxjs';
import type { Tenant } from '../auth/access.js';
import { Clock } from '../common/clock.js';
import { notFound, ProblemException } from '../common/problem.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { LiveUpdates } from './live-updates.js';

type Tx = Prisma.TransactionClient;
type Place = Pick<Business, 'timeZone'> & { id: string };
const WITH_NAMES = { service: { select: { name: true } }, resource: { select: { name: true } }, booking: { select: { startsAt: true } } } satisfies Prisma.QueueTicketInclude;
type TicketRow = Prisma.QueueTicketGetPayload<{ include: typeof WITH_NAMES }>;

const toTicket = (t: TicketRow): Ticket => ({
  id: t.id,
  number: t.number,
  status: t.status,
  name: t.name,
  serviceName: t.service.name,
  place: t.resource?.name ?? null,
  bookedFor: t.booking?.startsAt.toISOString() ?? null,
});
const BEAT_MS = 20_000;
/** A DATE column has no time and no zone; Prisma writes it as midnight in UTC. */
const dateOnly = (day: string) => new Date(`${day}T00:00:00Z`);

@Injectable()
export class QueueService {
  private readonly boards = new Map<string, Observable<Board>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly live: LiveUpdates,
  ) {}

  private async placeOf(where: { slug: string } | { id: string }): Promise<Place> {
    const business = await this.prisma.business.findUnique({ where, select: { id: true, timeZone: true, queue: true } });
    if (!business?.queue) throw notFound('queue');
    return business;
  }
  private today = (place: Place) => dayOf(this.clock.now(), place.timeZone);

  async board(slug: string): Promise<Board> {
    return this.readBoard(await this.placeOf({ slug }));
  }

  private async readBoard(place: Place): Promise<Board> {
    const day = this.today(place);
    const rows = await this.prisma.forTenant(place.id, (tx) =>
      tx.queueTicket.findMany({
        where: { businessId: place.id, day: dateOnly(day), status: { in: ['WAITING', 'CALLED'] } },
        // No name is read, so none can slip out.
        select: { number: true, status: true, calledAt: true, resource: { select: { name: true } } },
        orderBy: [{ turnAt: 'asc' }, { number: 'asc' }],
      }),
    );
    const called = rows.filter((r) => r.status === 'CALLED').sort((a, b) => Number(b.calledAt) - Number(a.calledAt));
    return { day, called: called.map((r) => ({ number: r.number, place: r.resource!.name })), waiting: rows.filter((r) => r.status === 'WAITING').map((r) => r.number) };
  }

  /**
   * The board, and the whole board again after each change. Sending everything makes a lost connection harmless: the
   * browser connects again and is up to date, with nothing to catch up on.
   */
  async watch(slug: string): Promise<Observable<MessageEvent>> {
    const place = await this.placeOf({ slug });
    // First listen, then read: a change in between would otherwise reach nobody.
    await this.live.listening();
    let board = this.boards.get(place.id);
    if (!board) {
      const changes = this.live.of(place.id);
      const done = changes.pipe(ignoreElements(), endWith(null));
      board = merge(changes, interval(60_000)).pipe(
        takeUntil(done),
        startWith(null),
        // Ten changes in a moment are one new board, and the last one is never dropped.
        throttleTime(200, undefined, { leading: true, trailing: true }),
        switchMap(() => this.readBoard(place)),
        distinctUntilChanged((a, b) => JSON.stringify(a) === JSON.stringify(b)),
        // One query for all the screens and phones that watch this queue.
        shareReplay({ bufferSize: 1, refCount: true }),
      );
      this.boards.set(place.id, board);
    }
    const over = this.live.of(place.id).pipe(ignoreElements(), endWith(null));
    // A sign of life: proxies close a silent connection, writing is how we notice that somebody left, and a screen that
    // hears nothing knows that its number may be old. An event and not a comment, which browsers keep to themselves.
    const beats = interval(BEAT_MS).pipe(map((): MessageEvent => ({ type: 'beat', data: '' })));
    return merge(board.pipe(map((data): MessageEvent => ({ data }))), beats).pipe(takeUntil(over));
  }

  async list({ businessId }: Tenant): Promise<Ticket[]> {
    const place = await this.placeOf({ id: businessId });
    const rows = await this.prisma.forTenant(businessId, (tx) =>
      tx.queueTicket.findMany({ where: { businessId, day: dateOnly(this.today(place)), status: { in: ['WAITING', 'CALLED'] } }, include: WITH_NAMES, orderBy: [{ turnAt: 'asc' }, { number: 'asc' }] }),
    );
    return rows.map(toTicket);
  }

  async walkIn({ businessId }: Tenant, { name, serviceId }: WalkIn): Promise<Ticket> {
    const place = await this.placeOf({ id: businessId });
    const service = await this.prisma.service.findFirst({ where: { id: serviceId, businessId }, select: { id: true } });
    if (!service) throw notFound('service');
    return this.prisma.forTenant(businessId, async (tx) => toTicket(await this.join(tx, place, { name, serviceId, turnAt: this.clock.now() })));
  }

  /** Somebody with a booking is here: they keep the turn of the time they booked, before walk-ins who came earlier. */
  async arrived(tx: Tx, booking: { id: string; businessId: string; customerName: string; serviceId: string; resourceId: string; startsAt: Date }): Promise<void> {
    const business = await tx.business.findUniqueOrThrow({ where: { id: booking.businessId }, select: { id: true, timeZone: true, queue: true } });
    if (!business.queue) return;
    await this.join(tx, business, { name: booking.customerName, serviceId: booking.serviceId, resourceId: booking.resourceId, bookingId: booking.id, turnAt: booking.startsAt });
  }

  /** The visit was finished from the list of the day. */
  async visitDone(tx: Tx, businessId: string, bookingId: string): Promise<void> {
    await tx.queueTicket.updateMany({ where: { businessId, bookingId, status: { in: ['WAITING', 'CALLED'] } }, data: { status: 'DONE' } });
  }

  private async join(tx: Tx, place: Place, ticket: { name: string; serviceId: string; turnAt: Date; resourceId?: string; bookingId?: string }): Promise<TicketRow> {
    const day = this.today(place);
    // One statement that counts: with "read the highest, add one" two people at the desk get the same number.
    const [counter] = await tx.$queryRaw<[{ number: number }]>`
      INSERT INTO queue_days AS d (business_id, day, last_number) VALUES (${place.id}::uuid, ${day}::date, 1)
      ON CONFLICT (business_id, day) DO UPDATE SET last_number = d.last_number + 1 RETURNING last_number AS number`;
    return tx.queueTicket.create({ data: { businessId: place.id, day: dateOnly(day), number: counter.number, ...ticket }, include: WITH_NAMES });
  }

  /** The next person this room can help: booked with it, or a walk-in for something it does. */
  async callNext({ businessId }: Tenant, resourceId: string): Promise<Ticket> {
    const place = await this.placeOf({ id: businessId });
    const day = this.today(place);
    return this.prisma.forTenant(businessId, async (tx) => {
      // Two presses for one room take turns, so the second sees who the first one called.
      const room = await tx.$queryRaw<unknown[]>`SELECT id FROM resources WHERE id = ${resourceId}::uuid AND business_id = ${businessId}::uuid FOR NO KEY UPDATE`;
      if (!room.length) throw notFound('room');
      const inside = await tx.queueTicket.findFirst({ where: { businessId, resourceId, day: dateOnly(day), status: 'CALLED' }, select: { number: true } });
      if (inside) throw new ProblemException(409, 'ROOM_BUSY', `Finish with number ${inside.number} first`);
      // Two rooms at once must not get one person. FOR UPDATE alone is enough for that; SKIP LOCKED also lets the second
      // room take the next person now, and not wait until the first room's transaction is over.
      const [next] = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM queue_tickets
        WHERE business_id = ${businessId}::uuid AND day = ${day}::date AND status = 'WAITING'
          AND (resource_id = ${resourceId}::uuid OR (resource_id IS NULL AND service_id IN (SELECT service_id FROM service_resources WHERE resource_id = ${resourceId}::uuid)))
        ORDER BY turn_at, number LIMIT 1 FOR UPDATE SKIP LOCKED`;
      if (!next) throw new ProblemException(409, 'QUEUE_EMPTY', 'Nobody is waiting for this room');
      return toTicket(await tx.queueTicket.update({ where: { id: next.id }, data: { status: 'CALLED', resourceId, calledAt: this.clock.now() }, include: WITH_NAMES }));
    });
  }

  /** Helped, or gone home. The booking behind the ticket follows. */
  async close({ businessId }: Tenant, id: string, { status }: CloseTicket): Promise<Ticket> {
    return this.prisma.forTenant(businessId, async (tx) => {
      const row = await tx.queueTicket.findFirst({ where: { id, businessId }, include: WITH_NAMES });
      if (!row) throw notFound('ticket');
      if (row.status === status) return toTicket(row);
      const from = status === 'DONE' ? (['CALLED'] as const) : (['WAITING', 'CALLED'] as const);
      const { count } = await tx.queueTicket.updateMany({ where: { id, businessId, status: { in: [...from] } }, data: { status } });
      if (!count) throw new ProblemException(409, 'ILLEGAL_TRANSITION', status === 'DONE' ? 'Call this person first' : 'This visit is already over');
      if (row.bookingId && status === 'DONE') await tx.booking.updateMany({ where: { id: row.bookingId, businessId, status: 'ARRIVED' }, data: { status: 'DONE' } });
      return toTicket({ ...row, status });
    });
  }
}
