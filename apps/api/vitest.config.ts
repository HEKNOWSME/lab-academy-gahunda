import { defineConfig } from 'vitest/config';
import { tags } from '../../labs/tags.js';
import { WORKERS } from './test/database.js';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
    tags,
    maxWorkers: WORKERS,
    setupFiles: './test/own-database.ts',
    globalSetup: './test/database.ts',
    testTimeout: 20_000,
  },
});
