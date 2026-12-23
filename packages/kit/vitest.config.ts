import { defineConfig } from 'vitest/config';
import { tags } from '../../labs/tags.js';

export default defineConfig({ test: { include: ['src/**/*.test.ts'], tags } });
