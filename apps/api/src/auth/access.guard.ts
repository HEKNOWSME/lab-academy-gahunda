import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { roleCan } from '@gahunda/contract';
import { ProblemException } from '../common/problem.js';
import { ACCESS, type Access, type AppRequest } from './access.js';
import { SessionsService } from './sessions.service.js';

/** Runs on every route, and on every tool a model or an agent calls. A route that does not say who may use it is closed: forgetting is safe. */
@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const access = this.reflector.getAllAndOverride<Access | undefined>(ACCESS, [context.getHandler(), context.getClass()]);
    if (access?.kind === 'public') return true;
    if (!access) throw new ProblemException(403, 'FORBIDDEN', 'This route has no access rule yet');
    // Tools can be called by models and by other people's agents: until one needs to know who asks, only public ones run.
    if (context.getType() !== 'http') throw new ProblemException(403, 'FORBIDDEN');

    const req = context.switchToHttp().getRequest<AppRequest>();
    const user = await this.sessions.userOf(req.headers.cookie);
    if (!user) throw new ProblemException(401, 'NOT_SIGNED_IN');
    req.user = user;
    if (access.kind === 'signed-in') return true;

    const membership = user.memberships.find((m) => m.business.slug === req.params.business);
    if (!membership || !roleCan(membership.role, access.permission)) throw new ProblemException(403, 'FORBIDDEN');
    req.tenant = { businessId: membership.businessId, slug: membership.business.slug, role: membership.role };
    return true;
  }
}
