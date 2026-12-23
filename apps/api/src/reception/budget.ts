import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Clock } from '../common/clock.js';
import type { Env } from '../config/env.js';
import { PrismaService } from '../prisma/prisma.service.js';

/**
 * The tokens of one day, for all visitors together. An answer reserves the most it may use before it starts, in one
 * statement, so a hundred questions at once cannot all see "there is a little left".
 */
@Injectable()
export class TokenBudget {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** Null when the day has too little left. `settle` gives back what was not used. */
  async reserve(tokens: number): Promise<{ settle(used: number): Promise<void> } | null> {
    const limit = this.config.get('ASSISTANT_DAILY_TOKENS', { infer: true });
    if (tokens > limit) return null;
    const day = new Date(this.clock.now().toISOString().slice(0, 10));
    const taken = await this.prisma.$executeRaw`
      INSERT INTO assistant_days AS d (day, tokens) VALUES (${day}, ${tokens})
      ON CONFLICT (day) DO UPDATE SET tokens = d.tokens + ${tokens} WHERE d.tokens + ${tokens} <= ${limit}`;
    if (!taken) return null;
    return { settle: async (used) => void (await this.prisma.assistantDay.update({ where: { day }, data: { tokens: { increment: used - tokens } } })) };
  }
}
