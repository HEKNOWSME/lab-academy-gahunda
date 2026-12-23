import { Injectable, Logger, type BeforeApplicationShutdown } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Client } from 'pg';
import { filter, Subject, type Observable } from 'rxjs';
import type { Env } from '../config/env.js';

const EVERYONE = '*';

/**
 * Hears `announce_queue()` from the database, whichever server made the change. One connection for the whole app,
 * opened when somebody first listens. A pooler that shares connections between transactions cannot carry LISTEN:
 * give LISTEN_URL a direct connection there.
 */
@Injectable()
export class LiveUpdates implements BeforeApplicationShutdown {
  private readonly logger = new Logger('LiveUpdates');
  private readonly changes = new Subject<string>();
  private readonly url: string;
  private client?: Client;
  private ready?: Promise<void>;
  private stopped = false;

  constructor(config: ConfigService<Env, true>) {
    this.url = config.get('LISTEN_URL', { infer: true }) ?? config.get('DATABASE_URL', { infer: true });
  }

  /** Resolves when nothing can be missed any more: read the current state after it, not before. */
  listening(): Promise<void> {
    return (this.ready ??= this.connect());
  }

  /** One signal for each change, without saying what changed. */
  of(businessId: string): Observable<string> {
    return this.changes.pipe(filter((id) => id === businessId || id === EVERYONE));
  }

  private async connect(): Promise<void> {
    const client = new Client({ connectionString: this.url, keepAlive: true });
    client.on('notification', ({ payload }) => payload && this.changes.next(payload));
    client.on('error', (e) => this.logger.warn(`Lost the connection: ${e.message}`));
    client.on('end', () => this.again(client));
    try {
      await client.connect();
      await client.query('LISTEN gahunda_queue');
      this.client = client;
    } catch (error) {
      this.ready = undefined;
      await client.end().catch(() => undefined);
      throw error;
    }
  }

  /** While we were deaf anything may have changed, so everybody reads again. */
  private again(client: Client): void {
    if (this.stopped || this.client !== client) return;
    this.client = undefined;
    this.ready = undefined;
    const attempt = (wait: number) => {
      setTimeout(() => {
        if (this.stopped) return;
        this.listening().then(
          () => this.changes.next(EVERYONE),
          () => attempt(Math.min(wait * 2, 30_000)),
        );
      }, wait).unref();
    };
    attempt(500);
  }

  /** Open streams would keep the server from closing: end them first. */
  async beforeApplicationShutdown(): Promise<void> {
    this.stopped = true;
    this.changes.complete();
    await this.client?.end();
  }
}
