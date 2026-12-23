import { randomUUID } from 'node:crypto';
import { Logger, type BeforeApplicationShutdown } from '@nestjs/common';
import type { Amount } from '@gahunda/kit';
import { signWebhook } from '../common/webhook-signature.js';

export interface PaymentRequest extends Amount {
  /** Ours, and in every message about it. The same id again is the same payment, not a second one. */
  reference: string;
  phone: string;
}
export type ProviderStatus = 'WAITING' | 'PAID' | 'FAILED' | 'UNKNOWN';

/** The little that Gahunda needs from a company that moves money. */
export abstract class PaymentProvider {
  /** Asks the customer's phone. The answer comes later, as a webhook. */
  abstract request(payment: PaymentRequest): Promise<void>;
  /** For when no webhook came. */
  abstract status(reference: string): Promise<ProviderStatus>;
  /** Asked again for the same payment it gives nothing back twice, and says whether the first time is done. */
  abstract refund(reference: string, amount: Amount): Promise<'WAITING' | 'DONE'>;
}

/**
 * Mobile money for practice: no money moves. It behaves like the real ones on a bad day: it answers after a moment and
 * tells you everything twice. A number that ends in 00 refuses to pay.
 */
export class PracticeMobileMoney extends PaymentProvider implements BeforeApplicationShutdown {
  private readonly logger = new Logger('PracticeMobileMoney');
  private readonly payments = new Map<string, { status: ProviderStatus; refunded: boolean } & Amount>();
  private readonly timers = new Set<ReturnType<typeof setTimeout>>();

  constructor(
    private readonly url: string,
    private readonly secret: string,
    private readonly delayMs = 2_000,
  ) {
    super();
  }

  request({ reference, phone, amount, currency }: PaymentRequest): Promise<void> {
    if (this.payments.has(reference)) return Promise.resolve();
    const payment = { status: 'WAITING' as ProviderStatus, refunded: false, amount, currency };
    this.payments.set(reference, payment);
    this.later(() => {
      payment.status = phone.endsWith('00') ? 'FAILED' : 'PAID';
      this.tell(payment.status === 'PAID' ? 'payment.paid' : 'payment.failed', reference, payment);
    });
    return Promise.resolve();
  }

  status(reference: string): Promise<ProviderStatus> {
    return Promise.resolve(this.payments.get(reference)?.status ?? 'UNKNOWN');
  }

  refund(reference: string, amount: Amount): Promise<'WAITING' | 'DONE'> {
    const payment = this.payments.get(reference);
    if (payment?.refunded) return Promise.resolve('DONE');
    if (payment) payment.refunded = true;
    this.later(() => this.tell('refund.done', reference, amount));
    return Promise.resolve('WAITING');
  }

  private tell(type: string, reference: string, { amount, currency }: Amount): void {
    const body = JSON.stringify({ id: `evt_${randomUUID()}`, type, reference, amount, currency });
    for (const wait of [0, 300]) {
      this.later(async () => {
        const res = await fetch(this.url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-signature': signWebhook(this.secret, body, new Date()) }, body, signal: AbortSignal.timeout(5_000) }).catch(() => null);
        if (!res?.ok) this.logger.warn(`The webhook ${type} was answered with ${res?.status ?? 'nothing'}`);
      }, wait);
    }
  }

  private later(work: () => void, ms = this.delayMs): void {
    const timer = setTimeout(() => {
      this.timers.delete(timer);
      work();
    }, ms);
    this.timers.add(timer);
  }
  beforeApplicationShutdown(): void {
    for (const timer of this.timers) clearTimeout(timer);
  }
}
