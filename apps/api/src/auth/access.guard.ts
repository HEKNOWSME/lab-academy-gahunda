import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ProblemException } from '../common/problem.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ACCESS, type Access, type AppRequest } from './access.js';
import { SessionsService } from './sessions.service.js';

/** Prototype: it knows who is asking, and does not ask whether they work there. Lab 16 does. */
@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionsService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const access = this.reflector.getAllAndOverride<Access | undefined>(ACCESS, [context.getHandler(), context.getClass()]);
    if (!access || access.kind === 'public' || context.getType() !== 'http') return true;

    const req = context.switchToHttp().getRequest<AppRequest>();
    const user = await this.sessions.userOf(req.headers.cookie);
    if (!user) throw new ProblemException(401, 'NOT_SIGNED_IN');
    req.user = user;
    if (access.kind === 'signed-in') return true;

    const business = await this.prisma.business.findUniqueOrThrow({ where: { slug: String(req.params.business) } });
    req.tenant = { businessId: business.id, slug: business.slug, role: 'OWNER' };
    return true;
  }
}
