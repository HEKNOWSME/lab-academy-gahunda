import type { Booking, BookingFile } from '@gahunda/contract';
import type { Prisma } from '../generated/prisma/client.js';

export const WITH_NAMES = {
  service: { select: { name: true } },
  resource: { select: { name: true } },
  business: { select: { currency: true } },
  payments: { select: { status: true }, orderBy: { createdAt: 'desc' }, take: 1 },
  files: { select: { id: true, name: true, type: true, size: true }, where: { key: { not: null } }, orderBy: { createdAt: 'asc' } },
} satisfies Prisma.BookingInclude;
export type BookingRow = Prisma.BookingGetPayload<{ include: typeof WITH_NAMES }>;

/** What a customer may see of a booking. */
export function toBooking(b: BookingRow): Booking {
  const money = (amount: number) => ({ amount, currency: b.business.currency });
  return {
    reference: b.reference,
    status: b.status,
    startsAt: b.startsAt.toISOString(),
    endsAt: b.endsAt.toISOString(),
    serviceName: b.service.name,
    resourceName: b.resource.name,
    price: money(b.priceAmount),
    deposit: b.depositAmount === null ? null : money(b.depositAmount),
    expiresAt: b.status === 'PENDING' ? (b.expiresAt?.toISOString() ?? null) : null,
    payment: b.payments[0]?.status ?? null,
    files: b.files as BookingFile[],
  };
}
