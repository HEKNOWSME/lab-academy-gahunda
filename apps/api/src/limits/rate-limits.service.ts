import { createHmac } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Clock } from '../common/clock.js';
import { ProblemException } from '../common/problem.js';
import type { Env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';

export interface Limit {
  name: string;
  /** This many at once; after that, one more each time `seconds / times` has passed. */
  times: number;
  seconds: number;
}

/**
 * One counter for all servers, in one row and one statement. A bucket is described by a single moment, `full_at`:
 * when it would be full again if nobody took anything more. Each request moves it a step into the future, and is
 * refused when it would land further away than a whole bucket.
 */
@Injectable()
export class RateLimitsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async take({ name, times, seconds }: Limit, who: string): Promise<void> {
    // Addresses and emails are personal data: only a keyed hash is stored.
    const key = createHmac('sha256', this.config.get('APP_SECRET', { infer: true })).update(`limit:${name}:${who}`).digest('hex');
    const now = this.clock.now();
    const step = (seconds * 1000) / times;
    const next = new Date(now.getTime() + step);
    const latest = new Date(now.getTime() + seconds * 1000);
    // Rivals wait for each other at the conflicting row, and the WHERE is checked again on what the first one wrote.
    const taken = await this.prisma.$executeRaw`
      INSERT INTO rate_limits AS r (key, full_at) VALUES (${key}, ${next})
      ON CONFLICT (key) DO UPDATE SET full_at = GREATEST(r.full_at, ${now}) + ${step} * interval '1 millisecond'
      WHERE GREATEST(r.full_at, ${now}) + ${step} * interval '1 millisecond' <= ${latest}`;
    if (Math.random() < 0.01) await this.prisma.rateLimit.deleteMany({ where: { fullAt: { lt: now } } });
    if (taken) return;
    const row = await this.prisma.rateLimit.findUnique({ where: { key } });
    const wait = Math.max(1, Math.ceil(((row?.fullAt.getTime() ?? 0) + step - latest.getTime()) / 1000));
    throw new ProblemException(429, 'TOO_MANY_REQUESTS', `Try again in ${wait < 90 ? `${wait} seconds` : `${Math.ceil(wait / 60)} minutes`}`, undefined, wait);
  }
}
