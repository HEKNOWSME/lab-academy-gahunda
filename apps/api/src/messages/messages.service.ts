import { Injectable, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { BookingStatus } from '@gahunda/contract';
import { formatMoney } from '@gahunda/kit';
import { Clock } from '../common/clock.js';
import { manageToken } from '../common/secrets.js';
import type { Env } from '../config/env.js';
import type { JobKind, Prisma } from '../generated/prisma/client.js';
import { JobsService } from '../jobs/jobs.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { Mailer } from './mailer.js';

/** When a message still makes sense. Hours may lie between writing a job down and doing it. */
const STILL_TRUE = {
  BOOKING_CONFIRMED: ['CONFIRMED'],
  BOOKING_REMINDER: ['CONFIRMED'],
  BOOKING_CANCELLED: ['CANCELLED'],
} satisfies Partial<Record<JobKind, readonly BookingStatus[]>>;
type MessageKind = keyof typeof STILL_TRUE;
const REMINDER_HOURS = 24;

@Injectable()
export class MessagesService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mailer: Mailer,
    private readonly config: ConfigService<Env, true>,
    private readonly jobs: JobsService,
    private readonly clock: Clock,
  ) {}

  onModuleInit(): void {
    this.jobs.register(['BOOKING_CONFIRMED', 'BOOKING_REMINDER', 'BOOKING_CANCELLED'], (job) => this.send(job.kind as MessageKind, job.businessId, job.bookingId, job.id));
  }

  /** After a booking got its place. Not for one that still waits for its deposit. */
  async confirmed(tx: Prisma.TransactionClient, { id, businessId, startsAt, customerEmail }: { id: string; businessId: string; startsAt: Date; customerEmail: string | null }): Promise<void> {
    if (!customerEmail) return;
    const about = { businessId, bookingId: id, subjectId: id };
    await this.jobs.add(tx, { ...about, kind: 'BOOKING_CONFIRMED' });
    const reminder = new Date(startsAt.getTime() - REMINDER_HOURS * 3_600_000);
    // Booked for tomorrow morning: the confirmation is the reminder.
    if (reminder > this.clock.now()) await this.jobs.add(tx, { ...about, kind: 'BOOKING_REMINDER', runAt: reminder });
  }

  async cancelled(tx: Prisma.TransactionClient, { id, businessId, customerEmail }: { id: string; businessId: string; customerEmail: string | null }): Promise<void> {
    if (customerEmail) await this.jobs.add(tx, { businessId, bookingId: id, subjectId: id, kind: 'BOOKING_CANCELLED' });
  }

  private async send(kind: MessageKind, businessId: string, bookingId: string, id: string): Promise<void> {
    // Read now, not when the job was written: a reminder for a cancelled visit sends somebody across town for nothing.
    const b = await this.prisma.forTenant(businessId, (tx) =>
      tx.booking.findFirst({ where: { id: bookingId, businessId }, include: { service: { select: { name: true } }, resource: { select: { name: true } }, business: { select: { name: true, slug: true, timeZone: true, currency: true } } } }),
    );
    if (!b?.customerEmail || !(STILL_TRUE[kind] as readonly BookingStatus[]).includes(b.status)) return;
    const { business } = b;
    const part = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-GB', { timeZone: business.timeZone, ...options }).format(b.startsAt);
    const when = `${part({ weekday: 'long', day: 'numeric', month: 'long' })} at ${part({ hour: '2-digit', minute: '2-digit' })}`;
    const site = this.config.get('WEB_ORIGIN', { infer: true });
    const link = `${site}/${business.slug}/booking/${b.reference}/open?key=${manageToken(this.config.get('APP_SECRET', { infer: true }), b.id)}`;
    const visit = [`${b.service.name} with ${b.resource.name}`, `${when} (${business.timeZone.split('/').pop()!.replaceAll('_', ' ')} time)`, formatMoney({ amount: b.priceAmount, currency: business.currency }).replace(/\s/g, ' '), `Reference ${b.reference}`].join('\n');
    const { subject, text } = {
      BOOKING_CONFIRMED: { subject: `Booked: ${business.name}, ${when}`, text: `Hello ${b.customerName},\n\nYou are booked at ${business.name}.\n\n${visit}\n\nSee or cancel your booking:\n${link}\n` },
      BOOKING_REMINDER: { subject: `Reminder: ${business.name}, ${when}`, text: `Hello ${b.customerName},\n\nWe expect you at ${business.name}.\n\n${visit}\n\nYou cannot come? Please cancel, so somebody else can:\n${link}\n` },
      BOOKING_CANCELLED: { subject: `Cancelled: ${business.name}, ${when}`, text: `Hello ${b.customerName},\n\nThis booking at ${business.name} is cancelled.\n\n${visit}\n\nBook another time:\n${site}/${business.slug}\n` },
    }[kind];
    await this.mailer.send({ to: b.customerEmail, subject, text, id });
  }
}
