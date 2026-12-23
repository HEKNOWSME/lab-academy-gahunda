import type { ConfigService } from '@nestjs/config';
import { z } from 'zod';

const EnvSchema = z
  .object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  /** A direct connection for LISTEN, when DATABASE_URL goes through a pooler. */
  LISTEN_URL: z.url({ protocol: /^postgres(ql)?$/ }).optional(),
  /** One server is enough to do the jobs, but more do no harm. */
  RUN_JOBS: z.stringbool().default(true),
  /** Without these two, mails are only written to the log. */
  RESEND_API_KEY: z.string().min(1).optional(),
  MAIL_FROM: z.string().min(3).optional(),
  /** Left out: practice payments on your computer, none in production, where they would hand out free bookings. */
  PAYMENTS: z.enum(['off', 'practice']).optional(),
  /** Any S3-compatible bucket, kept private. Without one, files go to a folder here, and in production they are off. */
  S3_BUCKET: z.string().min(1).optional(),
  S3_ENDPOINT: z.url().optional(),
  S3_REGION: z.string().default('auto'),
  S3_ACCESS_KEY_ID: z.string().min(1).optional(),
  S3_SECRET_ACCESS_KEY: z.string().min(1).optional(),
  FILES_DIR: z.string().default('.files'),
  /** Either, both or none: without a model the receptionist answers with rules. Both have a free tier. */
  GEMINI_API_KEY: z.string().min(1).optional(),
  GROQ_API_KEY: z.string().min(1).optional(),
  /** For all visitors and businesses together. When they are spent, rules answer until the next day (UTC). */
  ASSISTANT_DAILY_TOKENS: z.coerce.number().int().min(0).default(300_000),
  /** The same value in the web app, which then says which visitor a request is for. */
  PROXY_SECRET: z.string().optional(),
  APP_SECRET: z.string(),
  WEB_ORIGIN: z.url({ protocol: /^https?$/ }).transform((u) => new URL(u).origin),
});
export type Env = z.infer<typeof EnvSchema>;

/** Lab 21 makes this work: until then staff mark a deposit as received. */
export const paymentsMode = (_config: ConfigService<Env, true>): 'off' | 'practice' => 'off';

/** Lab 19 makes this work: until then a booking takes no files. */
export const filesMode = (_config: ConfigService<Env, true>): 'off' | 'local' | 's3' => 'off';

/** Prototype: a wrong setting is found out later, by a customer. */
export function validateEnv(raw: Record<string, unknown>): Env {
  const result = EnvSchema.safeParse(raw);
  return (result.data ?? raw) as Env;
}
