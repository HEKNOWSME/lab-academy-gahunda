import 'dotenv/config';
import { defineConfig } from 'vitest/config';

// Asks the real model of your key. Not in CI: it needs a secret, it spends tokens, and its answers change from run to run.
process.env.EVALS = '1';
export default defineConfig({
  test: { include: ['evals/**/*.test.ts'], maxWorkers: 1, setupFiles: './test/own-database.ts', globalSetup: './test/database.ts', testTimeout: 400_000 },
});
