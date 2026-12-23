import { Injectable } from '@nestjs/common';
import { NEVER, type Observable } from 'rxjs';

/** Lab 20 builds this: the database already says when a queue changes (announce_queue() in the queue migration), and nobody listens. */
@Injectable()
export class LiveUpdates {
  /** Resolves when nothing can be missed any more. */
  listening(): Promise<void> {
    return Promise.resolve();
  }

  /** One signal for each change of this business's queue. */
  of(_businessId: string): Observable<string> {
    return NEVER;
  }
}
