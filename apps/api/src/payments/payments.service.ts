import { randomUUID } from 'node:crypto';
import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { REFUND_HOURS } from '@gahunda/contract';
import { z } from 'zod';
import { Clock } from '../common/clock.js';
import { notFound, ProblemException } from '../common/problem.js';
import { paymentsMode, type Env } from '../config/env.js';
import { Prisma, type Booking, type Payment } from '../generated/prisma/client.js';
import { JobsService } from '../jobs/jobs.service.js';
import { RateLimitsService } from '../limits/rate-limits.service.js';
import { MessagesService } from '../messages/messages.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PaymentProvider } from './provider.js';

type Tx = Prisma.TransactionClient;
/** No webhook after this long: ask. */
const CHECK_AFTER_MS = 3 * 60_000;

export const WebhookSchema = z.object({
  type: z.string(),
  /** business.payment: the business opens the right door in the wall, and the payment must be behind it. */
  reference: z.string().regex(/^[0-9a-f-]{36}\.[0-9a-f-]{36}$/),
  amount: z.int(),
  currency: z.string(),
});
export type Webhook = z.infer<typeof WebhookSchema>;

@Injectable()
export class PaymentsService implements OnModuleInit {
  private readonly logger = new Logger('Payments');

  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly provider: PaymentProvider,
    private readonly jobs: JobsService,
    private readonly messages: MessagesService,
    private readonly limits: RateLimitsService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  onModuleInit(): void {
    this.jobs.register(['PAYMENT_CHECK'], (job) => this.check(job.businessId, job.subjectId));
    this.jobs.register(['PAYMENT_REFUND'], (job) => this.refund(job.businessId, job.subjectId));
  }

  /** Asks the customer's phone for the deposit. Pressed twice, it asks once. */
  async start(booking: Booking, phone: string): Promise<void> {
    if (paymentsMode(this.config) === 'off') throw notFound('payment');
    // Somebody else's phone rings for this: a script must not use us to bother people.
    await this.limits.take({ name: 'pay-phone', times: 5, seconds: 600 }, phone);
    const { businessId, id: bookingId } = booking;
    const payment = await this.prisma.forTenant(businessId, async (tx) => {
      // Two presses take turns at the booking, and the second finds the payment of the first.
      await tx.$queryRaw`SELECT id FROM bookings WHERE id = ${bookingId}::uuid FOR NO KEY UPDATE`;
      const { status, depositAmount, business } = await tx.booking.findUniqueOrThrow({ where: { id: bookingId }, include: { business: { select: { currency: true } } } });
      if (status !== 'PENDING' || depositAmount === null) throw new ProblemException(409, 'ILLEGAL_TRANSITION', 'This booking has no deposit to pay');
      if (await tx.payment.findFirst({ where: { businessId, bookingId, status: 'STARTED' } })) return null;
      const made = await tx.payment.create({ data: { id: randomUUID(), businessId, bookingId, phone, amount: depositAmount, currency: business.currency, status: 'STARTED' } });
      await this.jobs.add(tx, { kind: 'PAYMENT_CHECK', businessId, bookingId, subjectId: made.id, runAt: new Date(this.clock.now().getTime() + CHECK_AFTER_MS) });
      return made;
    });
    if (!payment) return;
    try {
      // After the transaction: another company's slow answer must not hold our locks.
      await this.provider.request({ reference: `${businessId}.${payment.id}`, phone, amount: payment.amount, currency: payment.currency });
    } catch (error) {
      // We do not know whether they heard us, so this is not a "no". The check finds out.
      this.logger.warn(`Payment ${payment.id}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  /**
   * A message from the provider, already known to be genuine. It may come twice, late or in the wrong order. No list of
   * messages already seen is needed: a payment only moves forward, one message at a time, so an old one finds nothing to do.
   */
  async heard({ type, reference, amount, currency }: Webhook): Promise<void> {
    const [businessId, paymentId] = reference.split('.') as [string, string];
    await this.prisma.forTenant(businessId, async (tx) => {
      const payment = await this.lock(tx, businessId, paymentId);
      if (!payment) return this.logger.error(`A message about an unknown payment ${paymentId}`);
      if (amount !== payment.amount || currency !== payment.currency) return this.logger.error(`Payment ${paymentId}: ${amount} ${currency} is not what we asked for`);
      if (type === 'payment.paid') await this.paid(tx, payment);
      else if (type === 'payment.failed') await this.failed(tx, payment);
      else if (type === 'refund.done') await this.refunded(tx, payment);
    });
  }

  /** Webhooks get lost. What the provider says when we ask goes the same way as what it tells us. */
  private async check(businessId: string, paymentId: string): Promise<void> {
    const status = await this.provider.status(`${businessId}.${paymentId}`);
    if (status === 'WAITING') throw new Error('No answer from the customer yet');
    await this.prisma.forTenant(businessId, async (tx) => {
      const payment = await this.lock(tx, businessId, paymentId);
      if (payment) await (status === 'PAID' ? this.paid(tx, payment) : this.failed(tx, payment));
    });
  }

  /** Always at the booking, which cancelling locks too: with two different first locks they could wait for each other. */
  private async lock(tx: Tx, businessId: string, id: string): Promise<Payment | null> {
    await tx.$queryRaw`SELECT b.id FROM bookings b JOIN payments p ON p.booking_id = b.id WHERE p.id = ${id}::uuid FOR NO KEY UPDATE OF b`;
    return tx.payment.findFirst({ where: { id, businessId } });
  }

  private async paid(tx: Tx, payment: Payment): Promise<void> {
    // "Failed" may come before "paid" when messages overtake each other: money that arrived has the last word.
    if (payment.status !== 'STARTED' && payment.status !== 'FAILED') return;
    const { id, businessId, bookingId, amount } = payment;
    await tx.payment.update({ where: { id }, data: { status: 'PAID' } });
    await tx.ledgerEntry.create({ data: { businessId, paymentId: id, kind: 'DEPOSIT', amount } });
    // Also when the half hour is over, as long as nobody else took the time.
    const { count } = await tx.booking.updateMany({ where: { id: bookingId, businessId, status: 'PENDING' }, data: { status: 'CONFIRMED' } });
    const booking = await tx.booking.findUniqueOrThrow({ where: { id: bookingId } });
    if (count) await this.messages.confirmed(tx, booking);
    else {
      // They tried again after a "failed" that was not true, and now paid twice.
      const twice = await tx.payment.findFirst({ where: { businessId, bookingId, id: { not: id }, status: 'PAID' } });
      if (twice || booking.status === 'CANCELLED') await this.giveBack(tx, payment);
    }
  }

  private async failed(tx: Tx, { id, status }: Payment): Promise<void> {
    if (status === 'STARTED') await tx.payment.update({ where: { id }, data: { status: 'FAILED' } });
  }

  private async refunded(tx: Tx, { id, businessId, amount, status }: Payment): Promise<void> {
    if (status !== 'REFUNDING') return;
    await tx.payment.update({ where: { id }, data: { status: 'REFUNDED' } });
    await tx.ledgerEntry.create({ data: { businessId, paymentId: id, kind: 'REFUND', amount: -amount } });
  }

  /** The deposit goes back when the business cancels, or the customer does so in time. */
  async bookingCancelled(tx: Tx, booking: { id: string; businessId: string; startsAt: Date }, by: 'customer' | 'staff'): Promise<void> {
    const early = booking.startsAt.getTime() - this.clock.now().getTime() >= REFUND_HOURS * 3_600_000;
    if (by === 'customer' && !early) return;
    // A payment still under way is given back when it arrives.
    for (const payment of await tx.payment.findMany({ where: { businessId: booking.businessId, bookingId: booking.id, status: 'PAID' } })) await this.giveBack(tx, payment);
  }

  private async giveBack(tx: Tx, { id, businessId, bookingId }: Payment): Promise<void> {
    const { count } = await tx.payment.updateMany({ where: { id, businessId, status: 'PAID' }, data: { status: 'REFUNDING' } });
    if (count) await this.jobs.add(tx, { kind: 'PAYMENT_REFUND', businessId, bookingId, subjectId: id });
  }

  private async refund(businessId: string, id: string): Promise<void> {
    const payment = await this.prisma.forTenant(businessId, (tx) => tx.payment.findFirst({ where: { id, businessId, status: 'REFUNDING' } }));
    if (!payment) return;
    // Asked until it is done: the message that says so can get lost like any other.
    if ((await this.provider.refund(`${businessId}.${id}`, payment)) === 'WAITING') throw new Error('The refund is on its way');
    await this.prisma.forTenant(businessId, async (tx) => {
      const now = await this.lock(tx, businessId, id);
      if (now) await this.refunded(tx, now);
    });
  }
}
