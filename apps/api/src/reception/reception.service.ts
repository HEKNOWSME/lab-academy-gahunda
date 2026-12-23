import { Injectable } from '@nestjs/common';
import type { Ask, AssistantEvent, RateAnswer } from '@gahunda/contract';
import type { AppRequest } from '../auth/access.js';
import { notFound } from '../common/problem.js';

/** Lab 28 builds this. The rules, the desk and the page are ready and wait for it. */
@Injectable()
export class ReceptionService {
  async answer(_slug: string, _ask: Ask, _request: AppRequest, _signal: AbortSignal): Promise<AsyncGenerator<AssistantEvent>> {
    throw notFound('receptionist');
  }

  async rate(_slug: string, _id: string, _rating: RateAnswer): Promise<void> {
    throw notFound('answer to rate');
  }
}
