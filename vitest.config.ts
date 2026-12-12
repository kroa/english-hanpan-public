import { defineConfig } from 'vitest/config';

// `npm run test` runs every Vitest project: web (React, lib) and worker + shared.
export default defineConfig({
  test: {
    projects: ['web/vite.config.ts', 'worker/vitest.config.ts'],
  },
});
