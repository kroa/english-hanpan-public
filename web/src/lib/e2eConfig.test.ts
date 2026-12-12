import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** T107: the limits-ON E2E server builds into its own folder, so `npm run build` (dist/) can never pollute it. */
describe('playwright.config webServer output folders', () => {
  const config = readFileSync(new URL('../../playwright.config.ts', import.meta.url), 'utf8');
  const gitignore = readFileSync(new URL('../../../.gitignore', import.meta.url), 'utf8');

  it('limits-ON server builds and serves dist-e2e, not dist', () => {
    expect(config).toContain('--outDir ../dist-e2e --port ${PROD_PORT}');
    expect(config).toContain('VITE_ACCESS_LIMITS=on npx vite build --config web/vite.config.ts --outDir ../dist-e2e');
    expect(config).not.toContain('VITE_ACCESS_LIMITS=on npm run build');
  });

  it('ports can be moved with E2E_PORT_PROD / E2E_PORT_OPEN / E2E_PORT_DEV, keeping the old values as defaults', () => {
    expect(config).toContain('process.env.E2E_PORT_PROD ?? 4173');
    expect(config).toContain('process.env.E2E_PORT_OPEN ?? 4174');
    expect(config).toContain('process.env.E2E_PORT_DEV ?? 5173');
  });

  it('dist-e2e is git-ignored', () => {
    expect(gitignore.split(/\r?\n/)).toContain('dist-e2e/');
  });
});
