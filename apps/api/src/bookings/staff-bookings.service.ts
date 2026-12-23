import { Injectable } from '@nestjs/common';
import { canBecome, type BookingStatus, type Page, type StaffBooking, type StaffBookingsQuery } from '@gahunda/contract';
import { dayBounds, decodeCursor, encodeCursor } from '@gahunda/kit';
import type { Tenant } from '../auth/access.js';
import { Clock } from '../common/clock.js';
import { notFound, ProblemException, validationProblem } from '../common/problem.js';
import type { Prisma } from '../generated/prisma/client.js';
import { MessagesService } from '../messages/messages.service.js';
import { PaymentsService } from '../payments/payments.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { QueueService } from '../queue/queue.service.js';
import { releaseHolds } from './holds.js';
import { toBooking, WITH_NAMES, type BookingRow } from './view.js';

const toStaffBooking = (b: BookingRow): StaffBooking => ({
  ...toBooking(b),
  id: b.id,
  resourceId: b.resourceId,
  customerName: b.customerName,
  customerPhone: b.customerPhone,
  note: b.note,
});

/** Every query starts from the tenant: an id alone never opens another business's booking. */
@Injectable()
export class StaffBookingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly queue: QueueService,
    private readonly messages: MessagesService,
    private readonly payments: PaymentsService,
  ) {}

  async list({ businessId }: Tenant, { day, resource, cursor, limit }: StaffBookingsQuery): Promise<Page<StaffBooking>> {
    const after = cursor ? decodeCursor(cursor) : undefined;
    if (after === null) throw validationProblem([{ message: 'Not a cursor from this list', path: ['cursor'] }]);
    const where: Prisma.BookingWhereInput[] = [{ businessId }];
    if (resource) where.push({ resourceId: resource });
    if (day) {
      const { timeZone } = await this.prisma.business.findUniqueOrThrow({ where: { id: businessId }, select: { timeZone: true } });
      const { startsAt, endsAt } = dayBounds(day, timeZone);
      where.push({ startsAt: { gte: startsAt, lt: endsAt } });
    }
    if (after) where.push({ OR: [{ startsAt: { gt: after.at } }, { startsAt: after.at, id: { gt: after.id } }] });
    const rows = await this.prisma.forTenant(businessId, async (tx) => {
      await releaseHolds(tx, businessId, this.clock.now());
      return tx.booking.findMany({ where: { AND: where }, include: WITH_NAMES, orderBy: [{ startsAt: 'asc' }, { id: 'asc' }], take: limit + 1 });
    });
    const items = rows.slice(0, limit);
    const last = items.at(-1);
    return { items: items.map(toStaffBooking), nextCursor: rows.length > limit && last ? encodeCursor({ at: last.startsAt, id: last.id }) : null };
  }

  setStatus({ businessId }: Tenant, id: string, status: BookingStatus): Promise<StaffBooking> {
    return this.prisma.forTenant(businessId, async (tx) => {
      await releaseHolds(tx, businessId, this.clock.now());
      const row = await tx.booking.findFirst({ where: { id, businessId }, include: WITH_NAMES });
      if (!row) throw notFound('booking');
      if (row.status === status) return toStaffBooking(row);
      if (!canBecome(row.status, status)) throw new ProblemException(409, 'ILLEGAL_TRANSITION', `A booking that is ${row.status} cannot become ${status}`);
      const { count } = await tx.booking.updateMany({ where: { id, businessId, status: row.status }, data: { status } });
      if (!count) throw new ProblemException(409, 'ILLEGAL_TRANSITION', 'Someone changed this booking a moment ago');
      if (status === 'CONFIRMED') await this.messages.confirmed(tx, row);
      if (status === 'CANCELLED') {
        await this.messages.cancelled(tx, row);
        await this.payments.bookingCancelled(tx, row, 'staff');
      }
      if (status === 'ARRIVED') await this.queue.arrived(tx, row);
      if (status === 'DONE') await this.queue.visitDone(tx, businessId, id);
      return toStaffBooking(await tx.booking.findUniqueOrThrow({ where: { id }, include: WITH_NAMES }));
    });
  }
}
