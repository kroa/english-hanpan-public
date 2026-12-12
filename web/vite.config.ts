/// <reference types="vitest/config" />
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const webRoot = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  root: webRoot,
  plugins: [react()],
  build: {
    // Workers Static Assets serves the repo-root dist/ (see wrangler.toml).
    outDir: fileURLToPath(new URL('../dist', import.meta.url)),
    emptyOutDir: true,
    // Fonts stay files: CSP font-src is 'self' only (보안 정책), so small subsets must not become data: URIs.
    assetsInlineLimit: (file) => (/\.(woff2?|ttf|otf)$/i.test(file) ? false : undefined),
  },
  test: {
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    restoreMocks: true,
    // Component tests cover the limits-ON behaviour; the limits-OFF cases are explicit in lib/access tests and open.spec.ts.
    env: { VITE_ACCESS_LIMITS: 'on' },
    environment: 'node',
  },
});
