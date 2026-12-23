import { randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { SignIn } from '@gahunda/contract';
import { Clock } from '../common/clock.js';
import { ProblemException } from '../common/problem.js';
import { sha256 } from '../common/secrets.js';
import type { Env } from '../config/env.js';
import { RateLimitsService } from '../limits/rate-limits.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { SignedInUser } from './access.js';
import { checkPassword, hashPassword } from './password.js';

export const SESSION_COOKIE = 'gahunda_session';
const DAYS = 14;
/** Guesses at one account from a thousand addresses. High, because anyone could use it to keep the owner out. */
export const PER_ACCOUNT = { name: 'sign-in-account', times: 100, seconds: 3600 };
/** Checked when the email is unknown, so both answers take as long and an address cannot be probed. */
const NOBODY = hashPassword(randomBytes(16).toString('hex'));

function readCookie(header: string | undefined, name: string): string | undefined {
  for (const part of header?.split(';') ?? []) {
    const at = part.indexOf('=');
    if (part.slice(0, at).trim() === name) return part.slice(at + 1).trim();
  }
  return undefined;
}

@Injectable()
export class SessionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
    private readonly config: ConfigService<Env, true>,
    private readonly limits: RateLimitsService,
  ) {}

  /** Returns the cookie to set. A new token every time: one planted before sign-in is worth nothing (fixation). */
  async signIn({ email, password }: SignIn): Promise<string> {
    await this.limits.take(PER_ACCOUNT, email);
    const user = await this.prisma.user.findUnique({ where: { email }, select: { id: true, passwordHash: true } });
    const ok = await checkPassword(password, user?.passwordHash ?? (await NOBODY));
    if (!user || !ok) throw new ProblemException(401, 'WRONG_CREDENTIALS');
    const token = randomBytes(32).toString('base64url');
    const now = this.clock.now();
    await this.prisma.session.deleteMany({ where: { userId: user.id, expiresAt: { lte: now } } });
    await this.prisma.session.create({ data: { tokenHash: sha256(token), userId: user.id, expiresAt: new Date(now.getTime() + DAYS * 86_400_000) } });
    return this.cookie(token, DAYS * 86_400);
  }

  async signOut(cookies: string | undefined): Promise<string> {
    const token = readCookie(cookies, SESSION_COOKIE);
    // On the server too: a copied cookie stops working at once, which a signed token (JWT) cannot promise.
    if (token) await this.prisma.session.deleteMany({ where: { tokenHash: sha256(token) } });
    return this.cookie('', 0);
  }

  async userOf(cookies: string | undefined): Promise<SignedInUser | null> {
    const token = readCookie(cookies, SESSION_COOKIE);
    if (!token) return null;
    const session = await this.prisma.session.findUnique({
      where: { tokenHash: sha256(token), expiresAt: { gt: this.clock.now() } },
      select: {
        user: { select: { id: true, email: true, name: true, memberships: { select: { businessId: true, role: true, business: { select: { slug: true, name: true } } } } } },
      },
    });
    return session?.user ?? null;
  }

  private cookie(value: string, maxAge: number): string {
    // HttpOnly: no script reads it, so an XSS cannot carry it away.
    const secure = this.config.get('NODE_ENV', { infer: true }) === 'production' ? '; Secure' : '';
    return `${SESSION_COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
  }
}
