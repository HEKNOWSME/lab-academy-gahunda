/** Postgres error codes the app answers by name. */
export const EXCLUSION_VIOLATION = '23P01';
export const DEADLOCK = '40P01';

/**
 * The Postgres code inside a Prisma error. Prisma names the common ones (P2002 is a unique violation); the rest
 * keep the database's own code in the driver adapter's error, one or more `cause`s deep.
 */
export function pgCode(error: unknown): string | undefined {
  for (let e = error, depth = 0; e && typeof e === 'object' && depth < 6; depth++) {
    const { originalCode, code, meta, cause } = e as { originalCode?: unknown; code?: unknown; meta?: { driverAdapterError?: unknown; code?: unknown }; cause?: unknown };
    for (const c of [originalCode, code, meta?.code]) if (typeof c === 'string' && /^[0-9A-Z]{5}$/.test(c) && !/^P\d{4}$/.test(c)) return c;
    e = meta?.driverAdapterError ?? cause;
  }
  return undefined;
}
