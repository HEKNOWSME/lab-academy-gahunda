import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ProblemException } from '../common/problem.js';
import type { Env } from '../config/env.js';
import type { AppRequest } from './access.js';

const READS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Stops another site's page from acting with a visitor's cookie (CSRF). Browsers put `Origin` on every request
 * that changes something, and a page cannot forge it. No `Origin` means no browser, so no borrowed cookie.
 */
@Injectable()
export class OriginGuard implements CanActivate {
  constructor(private readonly config: ConfigService<Env, true>) {}

  canActivate(context: ExecutionContext): boolean {
    // A model's or an agent's tool call runs inside a request that was checked when it came in.
    if (context.getType() !== 'http') return true;
    const { method, headers } = context.switchToHttp().getRequest<AppRequest>();
    if (READS.has(method ?? 'GET') || !headers.origin || headers.origin === this.config.get('WEB_ORIGIN', { infer: true })) return true;
    throw new ProblemException(403, 'BAD_ORIGIN');
  }
}
