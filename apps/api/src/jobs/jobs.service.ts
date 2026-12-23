import { Injectable, Logger, type BeforeApplicationShutdown, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Clock } from '../common/clock.js';
import type { Env } from '../config/env.js';
import type { JobKind, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

const BATCH = 10;
const LEASE = '2 minutes';
/** Waits 1, 2, 4... minutes between tries: with 8 tries, about two hours. */
const MAX_ATTEMPTS = 8;

export interface Job {
  id: string;
  businessId: string;
  bookingId: string;
  /** What it is about: a booking or a payment. One job of a kind for each. */
  subjectId: string;
  kind: JobKind;
}

/**
 * Work that must happen later, kept in the database: a reminder for next Tuesday survives a deploy, and a job is
 * written down in the same transaction as the change it is about, so there is never one without the other.
 * A job can run twice (the server may stop just before it is marked as done): what it does must bear that.
 */
@Injectable()
export class JobsService implements OnApplicationBootstrap, OnModuleDestroy, BeforeApplicationShutdown {
  private readonly logger = new Logger('Jobs');
  private readonly workers = new Map<JobKind, (job: Job) => Promise<void>>();
  private timer?: ReturnType<typeof setTimeout>;
  private running?: Promise<unknown>;
  private stopped = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly config: ConfigService<Env, true>,
  ) {}

  /** Each module does its own kinds; this service does not know what they mean. */
  register(kinds: JobKind[], work: (job: Job) => Promise<void>): void {
    for (const kind of kinds) this.workers.set(kind, work);
  }

  async add(tx: Prisma.TransactionClient, ...jobs: (Omit<Job, 'id'> & { runAt?: Date })[]): Promise<void> {
    await tx.job.createMany({ data: jobs.map((j) => ({ ...j, runAt: j.runAt ?? this.clock.now() })), skipDuplicates: true });
  }

  /** Does what is due now. Any number of servers may call this at once. */
  async runDue(): Promise<number> {
    const rows = await this.prisma.$queryRaw<{ id: string; business_id: string; kind: JobKind; booking_id: string; subject_id: string; attempts: number }[]>`
      SELECT * FROM claim_jobs(${this.clock.now()}::timestamptz, ${BATCH}::int, ${LEASE}::interval, ${MAX_ATTEMPTS}::int)`;
    await Promise.all(rows.map((r) => this.run({ id: r.id, businessId: r.business_id, kind: r.kind, bookingId: r.booking_id, subjectId: r.subject_id }, r.attempts)));
    return rows.length;
  }

  private async run(job: Job, attempt: number): Promise<void> {
    const where = { id: job.id, businessId: job.businessId };
    try {
      const work = this.workers.get(job.kind);
      if (!work) throw new Error('Nobody does this kind of job');
      await work(job);
      await this.prisma.forTenant(job.businessId, (tx) => tx.job.updateMany({ where, data: { doneAt: this.clock.now(), lastError: null } }));
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      const last = attempt >= MAX_ATTEMPTS;
      this.logger[last ? 'error' : 'warn'](`${job.kind} ${job.id}, try ${attempt}${last ? ', given up' : ''}: ${reason}`);
      const runAt = new Date(this.clock.now().getTime() + 60_000 * 2 ** (attempt - 1));
      // If even this fails, the lease brings the job back.
      await this.prisma.forTenant(job.businessId, (tx) => tx.job.updateMany({ where, data: { runAt, lastError: reason.slice(0, 300) } })).catch(() => undefined);
    }
  }

  onApplicationBootstrap(): void {
    if (this.config.get('RUN_JOBS', { infer: true })) this.next(0);
  }

  /** One round after the other, never two at once; straight on while there is more. */
  private next(wait: number): void {
    if (this.stopped) return;
    this.timer = setTimeout(() => {
      this.running = this.runDue().then(
        (count) => this.next(count === BATCH ? 0 : 10_000),
        (error: unknown) => {
          this.logger.error(`Cannot reach the jobs: ${error instanceof Error ? error.message : String(error)}`);
          this.next(30_000);
        },
      );
    }, wait);
  }

  onModuleDestroy(): void {
    this.stopped = true;
    clearTimeout(this.timer);
  }
  /** The round that is under way may finish: PrismaService leaves the database open until after this. */
  async beforeApplicationShutdown(): Promise<void> {
    await this.running;
  }
}
