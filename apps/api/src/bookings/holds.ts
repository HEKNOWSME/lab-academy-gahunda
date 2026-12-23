import type { Prisma } from '../generated/prisma/client.js';

/** A PENDING booking whose time to pay is over. Everyone who counts busy times must leave these out. */
export const overdue = (_now: Date) => ({ id: { in: [] as string[] } }) satisfies Prisma.BookingWhereInput;

/** Prototype: nobody gives back the times whose deposit never came. Lab 14 does, without a timer. */
export async function releaseHolds(_tx: Prisma.TransactionClient, _businessId: string, _now: Date): Promise<void> {}
