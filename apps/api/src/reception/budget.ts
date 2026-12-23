import { Injectable } from '@nestjs/common';

/** Prototype: there is always enough. The bill comes later. */
@Injectable()
export class TokenBudget {
  reserve(_tokens: number): Promise<{ settle(used: number): Promise<void> } | null> {
    return Promise.resolve({ settle: () => Promise.resolve() });
  }
}
