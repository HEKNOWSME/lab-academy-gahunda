import { createHmac } from 'node:crypto';
import type { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env.js';
import { PracticeMobileMoney, type PaymentProvider } from './provider.js';

/** The practice provider lives in this app, so both ends can derive their secret from ours. A real one gives you its own. */
export const webhookSecret = (config: ConfigService<Env, true>): string => createHmac('sha256', config.get('APP_SECRET', { infer: true })).update('webhook:practice-mobile-money').digest('hex');

export function createProvider(config: ConfigService<Env, true>): PaymentProvider {
  return new PracticeMobileMoney(`http://127.0.0.1:${config.get('PORT', { infer: true })}/webhooks/mobile-money`, webhookSecret(config));
}
