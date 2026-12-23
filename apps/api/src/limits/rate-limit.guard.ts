import { Injectable, SetMetadata, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { AppRequest } from '../auth/access.js';
import { sameText } from '../common/secrets.js';
import type { Env } from '../config/env.js';
import { RateLimitsService, type Limit } from './rate-limits.service.js';

const LIMIT = 'gahunda:limit';
/** At most so many calls of this route by one visitor. Many people can share one address, so be generous. */
export const RateLimit = (limit: Limit) => SetMetadata(LIMIT, limit);

@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly limits: RateLimitsService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    // Tool calls are part of a request that was counted already.
    if (context.getType() !== 'http') return true;
    const limit = this.reflector.getAllAndOverride<Limit | undefined>(LIMIT, [context.getHandler(), context.getClass()]);
    if (limit) await this.limits.take(limit, this.visitor(context.switchToHttp().getRequest<AppRequest>()));
    return true;
  }

  /**
   * People reach the API through the web app, so every call comes from the web server's address. It says who is
   * behind it in a header, which counts only with the secret both know: anyone can send a header.
   */
  private visitor(req: AppRequest): string {
    const secret = this.config.get('PROXY_SECRET', { infer: true });
    const { 'x-visitor-ip': ip, 'x-proxy-secret': given } = req.headers;
    if (secret && typeof ip === 'string' && ip && typeof given === 'string' && sameText(given, secret)) return ip;
    return req.socket.remoteAddress ?? 'unknown';
  }
}
