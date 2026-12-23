import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { notFound } from '../common/problem.js';
import type { Booking, Prisma } from '../generated/prisma/client.js';

export const WebhookSchema = z.object({
  type: z.string(),
  /** business.payment: the business opens the right door in the wall, and the payment must be behind it. */
  reference: z.string().regex(/^[0-9a-f-]{36}\.[0-9a-f-]{36}$/),
  amount: z.int(),
  currency: z.string(),
});
export type Webhook = z.infer<typeof WebhookSchema>;

/** Lab 21 builds this. The provider, the tables and the pages are ready and wait for it. */
@Injectable()
export class PaymentsService {
  /** Asks the customer's phone for the deposit. */
  async start(_booking: Booking, _phone: string): Promise<void> {
    throw notFound('payment');
  }

  /** A message from the provider, already known to be genuine. */
  async heard(_message: Webhook): Promise<void> {}

  /** A booking was cancelled: does the deposit go back? */
  async bookingCancelled(_tx: Prisma.TransactionClient, _booking: { id: string; businessId: string; startsAt: Date }, _by: 'customer' | 'staff'): Promise<void> {}
}
