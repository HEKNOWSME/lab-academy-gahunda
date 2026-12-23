import { randomUUID } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { InMemoryDisk, STORAGE_MODULE_OPTIONS } from '@nestjs/storage';
import { FakeModel, overrideModels } from '@nestjs/ai/testing';
import { Test } from '@nestjs/testing';
import type { NestNodeApplication } from '@nestjs/platform-node';
import type { Business } from '@gahunda/contract';
import { SEED_PASSWORD, seed } from '../prisma/seed-data.js';
import { AppModule } from '../src/app.module.js';
import { APP_OPTIONS, configureApp, httpAdapter } from '../src/app.js';
import { hashPassword } from '../src/auth/password.js';
import { Clock } from '../src/common/clock.js';
import { Mailer, type Mail } from '../src/messages/mailer.js';
import { PaymentProvider, type PaymentRequest, type ProviderStatus } from '../src/payments/provider.js';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { PROXY_SECRET } from './database.js';

/** The settings travel with a hash, so people who sign in fifty times in the tests get a cheap one. The app's own stays slow. */
const quickHash = hashPassword(SEED_PASSWORD, { N: 2 ** 10, r: 8, p: 1 });

/** Monday 4 January 2027, 07:00 in Kigali. */
export const MONDAY = new Date('2027-01-04T05:00:00Z');

export interface Answer<T = any> {
  status: number;
  body: T;
  headers: Headers;
}

/** The real app on a free port with the real database, and a clock the test holds. */
export async function createTestApp({ realModels = false } = {}) {
  let now = MONDAY;
  const post = { mails: [] as Mail[], broken: false, send: async (mail: Mail) => {
    if (post.broken) throw new Error('The mail service answered 503');
    post.mails.push(mail);
  } };
  /** A payment company that does nothing until the test says so. */
  const bank = {
    asked: [] as PaymentRequest[],
    refunds: [] as string[],
    says: 'WAITING' as ProviderStatus,
    refundSays: 'WAITING' as 'WAITING' | 'DONE',
    broken: false,
    request: async (p: PaymentRequest) => {
      bank.asked.push(p);
      if (bank.broken) throw new Error('timeout');
    },
    status: async () => bank.says,
    refund: async (reference: string) => {
      bank.refunds.push(reference);
      return bank.refundSays;
    },
  };
  /** Files in memory, with addresses the test sends to its own port. */
  const disk = new InMemoryDisk({ signedUrls: { baseUrl: 'http://files.test/files', keys: ['test-signing-key-of-32-characters'] } });
  /** Models that say what the test tells them to. One without an answer fails, as a provider that is down. */
  const models = { main: new FakeModel(), backup: new FakeModel() };
  const builder = Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(Clock)
    .useValue({ now: () => now })
    .overrideProvider(PaymentProvider)
    .useValue(bank)
    .overrideProvider(STORAGE_MODULE_OPTIONS)
    .useValue({ disks: { private: disk } })
    .overrideProvider(Mailer)
    .useValue(post);
  const module = await (realModels ? builder : overrideModels(builder, { default: models.main, backup: models.backup })).compile();
  const app = configureApp(module.createNestApplication<NestNodeApplication>(httpAdapter(), APP_OPTIONS));
  await app.listen(0, '127.0.0.1');
  const { port } = app.getHttpServer().address() as { port: number };
  // The owner of the tables sees every business: for setting up and for looking behind the API's back.
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DIRECT_URL }) });

  async function call<T = any>(method: string, path: string, options: { body?: unknown; headers?: Record<string, string> } = {}): Promise<Answer<T>> {
    const res = await fetch(`http://127.0.0.1:${port}${path}`, {
      method,
      // Every call is another visitor, unless the test says who.
      headers: { 'x-visitor-ip': randomUUID(), 'x-proxy-secret': PROXY_SECRET, ...(options.body !== undefined ? { 'content-type': 'application/json' } : {}), ...options.headers },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : undefined, headers: res.headers };
  }

  return {
    app,
    prisma,
    /** What the API itself uses. */
    api: app.get(PrismaService),
    call,
    /** The mails that would have left, and a switch that breaks the service. */
    post,
    bank,
    disk,
    models,
    url: `http://127.0.0.1:${port}`,
    reset: async () => {
      post.mails.length = 0;
      post.broken = false;
      Object.assign(bank, { asked: [], refunds: [], says: 'WAITING', refundSays: 'WAITING', broken: false });
      disk.clear();
      return seed(prisma, await quickHash);
    },
    at: (time: Date | string | number) => (now = new Date(time)),
    close: async () => {
      await prisma.$disconnect();
      await app.close();
    },
    business: async (slug: string) => (await call<Business>('GET', `/businesses/${slug}`)).body,
    /** Returns the headers of a signed-in browser. */
    signIn: async (email: string) => {
      const res = await call('POST', '/auth/sign-in', { body: { email, password: SEED_PASSWORD } });
      return { cookie: res.headers.get('set-cookie')!.split(';')[0]! };
    },
  };
}
export type TestApp = Awaited<ReturnType<typeof createTestApp>>;
