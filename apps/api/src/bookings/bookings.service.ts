import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { canBecome, type Booking, type BookingCreated, type CreateBooking } from '@gahunda/contract';
import { dayBounds, dayOf, freeSlots, overlaps, retry } from '@gahunda/kit';
import { Clock } from '../common/clock.js';
import { notFound, ProblemException } from '../common/problem.js';
import { manageToken, newReference, sameText, sha256 } from '../common/secrets.js';
import type { Env } from '../config/env.js';
import { Prisma } from '../generated/prisma/client.js';
import { MessagesService } from '../messages/messages.service.js';
import { PaymentsService } from '../payments/payments.service.js';
import { EXCLUSION_VIOLATION, pgCode } from '../prisma/db-errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { releaseHolds } from './holds.js';
import { toBooking, WITH_NAMES, type BookingRow } from './view.js';

type Tx = Prisma.TransactionClient;
const isTaken = (error: unknown) => error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
/** Long enough to pay from a phone, short enough that a pitch is not lost for the evening. */
const HOLD_MINUTES = 30;
const taken = () => new ProblemException(409, 'SLOT_TAKEN', 'Choose another time: this one was booked a moment ago');

@Injectable()
export class BookingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly config: ConfigService<Env, true>,
    private readonly messages: MessagesService,
    private readonly payments: PaymentsService,
  ) {}

  /**
   * Books a slot once, however many people want it and however often the request is repeated.
   * 1. The idempotency key is claimed first: a repeat waits for the first to finish, then gets its booking.
   * 2. The resource rows are locked, so rivals for the same nurse or pitch take turns.
   * 3. The database's exclusion constraint has the last word, whatever this code does.
   */
  async book(slug: string, input: CreateBooking, key: string): Promise<BookingCreated> {
    const business = await this.prisma.business.findUnique({ where: { slug }, include: { hours: true } });
    if (!business) throw notFound('business');
    const requestHash = sha256(JSON.stringify([input.serviceId, input.resourceId ?? null, Date.parse(input.startsAt), input.customerName, input.customerPhone, input.customerEmail ?? null, input.note]));
    try {
      // A reference is random: once in a long while it exists already, and the whole attempt runs again.
      const row = await retry(() => this.prisma.forTenant(business.id, (tx) => this.bookInside(tx, business, input, key, requestHash)), { when: isTaken, baseMs: 5 });
      return { ...toBooking(row), manageToken: manageToken(this.config.get('APP_SECRET', { infer: true }), row.id) };
    } catch (error) {
      if (pgCode(error) === EXCLUSION_VIOLATION) throw taken();
      throw error;
    }
  }

  private async bookInside(tx: Tx, business: Prisma.BusinessGetPayload<{ include: { hours: true } }>, input: CreateBooking, key: string, requestHash: string): Promise<BookingRow> {
    const now = this.clock.now();
    const businessId = business.id;

    // ON CONFLICT DO NOTHING waits for a rival transaction with the same key to end.
    const { count: claimed } = await tx.idempotencyKey.createMany({ data: [{ businessId, key, requestHash }], skipDuplicates: true });
    if (!claimed) {
      const first = await tx.idempotencyKey.findUniqueOrThrow({ where: { businessId_key: { businessId, key } }, include: { booking: { include: WITH_NAMES } } });
      if (first.requestHash !== requestHash || !first.booking) throw new ProblemException(422, 'IDEMPOTENCY_MISMATCH');
      return first.booking;
    }

    const service = await tx.service.findFirst({
      where: { id: input.serviceId, businessId },
      include: { resources: { where: input.resourceId ? { resourceId: input.resourceId } : {}, select: { resourceId: true } } },
    });
    if (!service?.resources.length) throw notFound('service');

    const startsAt = new Date(input.startsAt);
    const span = { startsAt, endsAt: new Date(startsAt.getTime() + service.minutes * 60_000) };
    const day = dayOf(startsAt, business.timeZone);
    const offered = freeSlots({ day, timeZone: business.timeZone, hours: business.hours, minutes: service.minutes, every: business.slotMinutes, noticeMinutes: business.noticeMinutes, now });
    if (!offered.some((s) => s.getTime() === startsAt.getTime())) throw new ProblemException(422, 'SLOT_UNAVAILABLE', 'Outside opening hours, in the past or too soon');

    const ids = service.resources.map((r) => r.resourceId);
    // Always in the same order, or two transactions could each hold what the other waits for.
    await tx.$queryRaw`SELECT id FROM resources WHERE id = ANY(${ids}::uuid[]) ORDER BY id FOR NO KEY UPDATE`;
    await releaseHolds(tx, businessId, now);
    const bounds = dayBounds(day, business.timeZone);
    const booked = await tx.booking.findMany({
      where: { resourceId: { in: ids }, status: { not: 'CANCELLED' }, startsAt: { lt: bounds.endsAt }, endsAt: { gt: bounds.startsAt } },
      select: { resourceId: true, startsAt: true, endsAt: true },
    });
    const load = (id: string) => booked.filter((b) => b.resourceId === id).length;
    const [resourceId] = ids.filter((id) => !booked.some((b) => b.resourceId === id && overlaps(b, span))).sort((a, b) => load(a) - load(b));
    if (!resourceId) throw taken();

    const row = await tx.booking.create({
      data: {
        businessId,
        serviceId: service.id,
        resourceId,
        reference: newReference(),
        status: service.depositAmount === null ? 'CONFIRMED' : 'PENDING',
        expiresAt: service.depositAmount === null ? null : new Date(Math.min(now.getTime() + HOLD_MINUTES * 60_000, startsAt.getTime())),
        ...span,
        priceAmount: service.priceAmount,
        depositAmount: service.depositAmount,
        customerName: input.customerName,
        customerPhone: input.customerPhone,
        customerEmail: input.customerEmail,
        note: input.note,
      },
      include: WITH_NAMES,
    });
    await tx.idempotencyKey.update({ where: { businessId_key: { businessId, key } }, data: { bookingId: row.id } });
    if (row.status === 'CONFIRMED') await this.messages.confirmed(tx, row);
    return row;
  }

  /** For the customer, with the token from their booking. A wrong token and a wrong reference look the same. */
  async owned(slug: string, reference: string, token: string): Promise<BookingRow> {
    const business = await this.prisma.business.findUnique({ where: { slug }, select: { id: true } });
    if (!business) throw notFound('booking');
    const row = await this.prisma.forTenant(business.id, async (tx) => {
      await releaseHolds(tx, business.id, this.clock.now());
      return tx.booking.findUnique({ where: { businessId_reference: { businessId: business.id, reference } }, include: WITH_NAMES });
    });
    if (!row || !sameText(token, manageToken(this.config.get('APP_SECRET', { infer: true }), row.id))) throw notFound('booking');
    return row;
  }

  async read(slug: string, reference: string, token: string): Promise<Booking> {
    return toBooking(await this.owned(slug, reference, token));
  }

  async cancel(slug: string, reference: string, token: string): Promise<Booking> {
    const row = await this.owned(slug, reference, token);
    if (row.status === 'CANCELLED') return toBooking(row);
    if (!canBecome(row.status, 'CANCELLED')) throw new ProblemException(409, 'ILLEGAL_TRANSITION', 'This visit has already started or ended');
    // Only from the status just read: someone at the desk may have marked the arrival meanwhile.
    await this.prisma.forTenant(row.businessId, async (tx) => {
      const { count } = await tx.booking.updateMany({ where: { id: row.id, status: row.status }, data: { status: 'CANCELLED' } });
      if (!count) throw new ProblemException(409, 'ILLEGAL_TRANSITION', 'The booking changed a moment ago: open it again');
      await this.messages.cancelled(tx, row);
      await this.payments.bookingCancelled(tx, row, 'customer');
    });
    return this.read(slug, reference, token);
  }

  /** Asks the customer's phone for the deposit; the page then looks at the booking until the answer is there. */
  async pay(slug: string, reference: string, token: string, phone: string): Promise<Booking> {
    await this.payments.start(await this.owned(slug, reference, token), phone);
    return this.read(slug, reference, token);
  }
}
