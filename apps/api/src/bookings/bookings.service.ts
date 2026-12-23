import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { canBecome, type Booking, type BookingCreated, type CreateBooking } from '@gahunda/contract';
import { Clock } from '../common/clock.js';
import { notFound, ProblemException } from '../common/problem.js';
import { manageToken, newReference, sameText } from '../common/secrets.js';
import type { Env } from '../config/env.js';
import type { Prisma } from '../generated/prisma/client.js';
import { MessagesService } from '../messages/messages.service.js';
import { PaymentsService } from '../payments/payments.service.js';
import { EXCLUSION_VIOLATION, pgCode } from '../prisma/db-errors.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { releaseHolds } from './holds.js';
import { toBooking, WITH_NAMES, type BookingRow } from './view.js';

type Tx = Prisma.TransactionClient;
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
   * Prototype: it looks whether the time is free and then books it. It works on a quiet day. The Idempotency-Key is not
   * used yet, so a customer who presses twice on a bad connection books twice.
   */
  async book(slug: string, input: CreateBooking, _key: string): Promise<BookingCreated> {
    const business = await this.prisma.business.findUnique({ where: { slug }, include: { hours: true } });
    if (!business) throw notFound('business');
    try {
      const row = await this.prisma.forTenant(business.id, (tx) => this.bookInside(tx, business, input));
      return { ...toBooking(row), manageToken: manageToken(this.config.get('APP_SECRET', { infer: true }), row.id) };
    } catch (error) {
      if (pgCode(error) === EXCLUSION_VIOLATION) throw taken();
      throw error;
    }
  }

  private async bookInside(tx: Tx, business: Prisma.BusinessGetPayload<{ include: { hours: true } }>, input: CreateBooking): Promise<BookingRow> {
    const now = this.clock.now();
    const businessId = business.id;
    const service = await tx.service.findFirst({
      where: { id: input.serviceId, businessId },
      include: { resources: { where: input.resourceId ? { resourceId: input.resourceId } : {}, select: { resourceId: true } } },
    });
    if (!service?.resources.length) throw notFound('service');
    const startsAt = new Date(input.startsAt);
    const span = { startsAt, endsAt: new Date(startsAt.getTime() + service.minutes * 60_000) };
    const ids = service.resources.map((r) => r.resourceId);
    const booked = await tx.booking.findMany({ where: { resourceId: { in: ids }, startsAt, status: { not: 'CANCELLED' } }, select: { resourceId: true } });
    const resourceId = ids.find((id) => !booked.some((b) => b.resourceId === id));
    if (!resourceId) throw taken();
    const row = await tx.booking.create({
      data: {
        businessId,
        serviceId: service.id,
        resourceId,
        reference: newReference(),
        status: service.depositAmount === null ? 'CONFIRMED' : 'PENDING',
        expiresAt: service.depositAmount === null ? null : new Date(now.getTime() + HOLD_MINUTES * 60_000),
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
