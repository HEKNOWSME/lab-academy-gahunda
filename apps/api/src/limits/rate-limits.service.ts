import { Injectable } from '@nestjs/common';

export interface Limit {
  name: string;
  /** This many at once; after that, one more each time `seconds / times` has passed. */
  times: number;
  seconds: number;
}

/** Prototype: it counts nobody. */
@Injectable()
export class RateLimitsService {
  take(_limit: Limit, _who: string): Promise<void> {
    return Promise.resolve();
  }
}
