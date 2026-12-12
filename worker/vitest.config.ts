import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    name: 'worker',
    root: fileURLToPath(new URL('..', import.meta.url)),
    include: ['worker/src/**/*.test.ts', 'shared/**/*.test.ts'],
    restoreMocks: true,
    environment: 'node',
  },
});
