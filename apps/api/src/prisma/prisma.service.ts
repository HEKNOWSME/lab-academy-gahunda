import { Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import type { Env } from '../config/env.js';
import { PrismaClient, type Prisma } from '../generated/prisma/client.js';

/** Connects on the first query, so the app starts even while a sleeping free database wakes up. */
@Injectable()
export class PrismaService extends PrismaClient implements OnApplicationShutdown {
  constructor(config: ConfigService<Env, true>) {
    super({
      adapter: new PrismaPg({ connectionString: config.get('DATABASE_URL', { infer: true }), max: 10 }),
      // A busy moment queues for a connection instead of failing after the default 2 s.
      transactionOptions: { maxWait: 10_000, timeout: 10_000 },
    });
  }

  /**
   * Work for one business. Row-Level Security shows the transaction that business's bookings and no others, so a query
   * that forgets its `where` finds too little and never too much. Outside of it there are no bookings at all.
   */
  forTenant<T>(businessId: string, work: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.$transaction(async (tx) => {
      // The last argument: only until this transaction ends, because the connection goes to somebody else next.
      await tx.$queryRaw`SELECT set_config('app.business_id', ${businessId}, true)`;
      return work(tx);
    });
  }

  /** Last of all. Nest runs onModuleDestroy while requests are still being answered, and they need the database. */
  async onApplicationShutdown(): Promise<void> {
    await this.$disconnect();
  }
}
