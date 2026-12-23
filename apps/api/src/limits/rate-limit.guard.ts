import { Injectable, SetMetadata, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AppRequest } from '../auth/access.js';
import { RateLimitsService, type Limit } from './rate-limits.service.js';

const LIMIT = 'gahunda:limit';
/** At most so many calls of this route by one visitor. Many people can share one address, so be generous. */
export const RateLimit = (limit: Limit) => SetMetadata(LIMIT, limit);

@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly limits: RateLimitsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    // Tool calls are part of a request that was counted already.
    if (context.getType() !== 'http') return true;
    const limit = this.reflector.getAllAndOverride<Limit | undefined>(LIMIT, [context.getHandler(), context.getClass()]);
    if (limit) await this.limits.take(limit, this.visitor(context.switchToHttp().getRequest<AppRequest>()));
    return true;
  }

  /** Prototype: it believes whoever says so. */
  private visitor(req: AppRequest): string {
    const { 'x-visitor-ip': ip } = req.headers;
    return typeof ip === 'string' ? ip : (req.socket.remoteAddress ?? 'unknown');
  }
}
