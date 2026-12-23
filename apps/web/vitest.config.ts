import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { tags } from '../../labs/tags.js';

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/** Components and server code in small: the whole site runs in e2e/. */
export default defineConfig({
  resolve: { alias: { '@': at('./src'), 'server-only': at('./test/server-only.ts') } },
  test: { include: ['test/**/*.test.{ts,tsx}'], environment: 'happy-dom', setupFiles: './test/setup.ts', tags },
});
