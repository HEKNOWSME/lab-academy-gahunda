import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Clock } from '../common/clock.js';
import type { Env } from '../config/env.js';
import type { JobKind, Prisma } from '../generated/prisma/client.js';

export interface Job {
  id: string;
  businessId: string;
  bookingId: string;
  /** What it is about: a booking or a payment. One job of a kind for each. */
  subjectId: string;
  kind: JobKind;
}

/** Prototype: work for later is a timer. Every deploy forgets all reminders. Lab 20 writes them down. */
@Injectable()
export class JobsService {
  private readonly logger = new Logger('Jobs');
  private readonly workers = new Map<JobKind, (job: Job) => Promise<void>>();

  constructor(
    private readonly clock: Clock,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** Each module does its own kinds; this service does not know what they mean. */
  register(kinds: JobKind[], work: (job: Job) => Promise<void>): void {
    for (const kind of kinds) this.workers.set(kind, work);
  }

  async add(_tx: Prisma.TransactionClient, ...jobs: (Omit<Job, 'id'> & { runAt?: Date })[]): Promise<void> {
    if (!this.config.get('RUN_JOBS', { infer: true })) return;
    for (const { runAt, ...job } of jobs) {
      const wait = Math.max(1_000, (runAt?.getTime() ?? 0) - this.clock.now().getTime());
      setTimeout(() => void this.workers.get(job.kind)?.({ id: randomUUID(), ...job }).catch((e: unknown) => this.logger.error(e)), wait).unref();
    }
  }

  /** Does what is due now, and says how much that was. */
  async runDue(): Promise<number> {
    return 0;
  }
}
