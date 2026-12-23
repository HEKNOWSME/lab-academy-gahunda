/** Runs before each test file is loaded: points it at the database of its worker (test/database.ts). */
for (const name of ['DATABASE_URL', 'DIRECT_URL']) {
  const url = new URL(process.env[name]!);
  url.pathname += `_${process.env.VITEST_POOL_ID}`;
  process.env[name] = url.href;
}
