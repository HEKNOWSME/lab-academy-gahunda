import type { Prisma } from '../generated/prisma/client.js';

/** A PENDING booking whose time to pay is over. Everyone who counts busy times must leave these out. */
export const overdue = (now: Date) => ({ status: 'PENDING', expiresAt: { lte: now } }) satisfies Prisma.BookingWhereInput;

/**
 * Gives back the times whose deposit never came. No timer runs: whoever looks next at a booking or wants its slot does
 * it first, so nobody ever sees an overdue one, and there is no job that can silently stop.
 */
export async function releaseHolds(tx: Prisma.TransactionClient, businessId: string, now: Date): Promise<void> {
  // Locked in one order: two people releasing the same two holds must not each wait for the other.
  await tx.$executeRaw`
    UPDATE bookings SET status = 'CANCELLED', updated_at = ${now} WHERE id IN (
      SELECT id FROM bookings WHERE business_id = ${businessId}::uuid AND status = 'PENDING' AND expires_at <= ${now} ORDER BY id FOR UPDATE)`;
}
