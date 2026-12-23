import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type { SignIn } from '@gahunda/contract';
import { ProblemException } from '../common/problem.js';
import { RateLimitsService } from '../limits/rate-limits.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { SignedInUser } from './access.js';
import { checkPassword } from './password.js';

export const SESSION_COOKIE = 'gahunda_session';
/** Guesses at one account from a thousand addresses. High, because anyone could use it to keep the owner out. */
export const PER_ACCOUNT = { name: 'sign-in-account', times: 100, seconds: 3600 };

const readCookie = (header: string | undefined, name: string): string | undefined => header?.split('; ').find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1);

/** Prototype: it lets the right people in. Lab 15 keeps the others out. */
@Injectable()
export class SessionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly limits: RateLimitsService,
  ) {}

  /** Returns the cookie to set. */
  async signIn({ email, password }: SignIn): Promise<string> {
    await this.limits.take(PER_ACCOUNT, email);
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user) throw new ProblemException(401, 'WRONG_CREDENTIALS', 'Nobody has this email');
    if (!(await checkPassword(password, user.passwordHash))) throw new ProblemException(401, 'WRONG_CREDENTIALS', 'Wrong password');
    const token = randomBytes(32).toString('hex');
    await this.prisma.session.create({ data: { tokenHash: token, userId: user.id, expiresAt: new Date('2099-01-01') } });
    return `${SESSION_COOKIE}=${token}; Path=/`;
  }

  async signOut(_cookies: string | undefined): Promise<string> {
    return `${SESSION_COOKIE}=; Path=/; Max-Age=0`;
  }

  async userOf(cookies: string | undefined): Promise<SignedInUser | null> {
    const token = readCookie(cookies, SESSION_COOKIE);
    if (!token) return null;
    const session = await this.prisma.session.findUnique({
      where: { tokenHash: token },
      select: { user: { select: { id: true, email: true, name: true, memberships: { select: { businessId: true, role: true, business: { select: { slug: true, name: true } } } } } } },
    });
    return session?.user ?? null;
  }
}
