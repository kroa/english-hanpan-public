import { defineConfig, devices, type Project } from '@playwright/test';

/** Ports can be moved with E2E_PORT_PROD / E2E_PORT_OPEN / E2E_PORT_DEV (several runs at once); the defaults are below. */
/** Production build (vite preview): the real app flow. */
const PROD_PORT = Number(process.env.E2E_PORT_PROD ?? 4173);
/** Production build with the access limits OFF (the shipped default during the test period, T94). */
const OPEN_PORT = Number(process.env.E2E_PORT_OPEN ?? 4174);
/** Vite dev server: /dev/showcase exists only here (ADR 0009 3절). */
const DEV_PORT = Number(process.env.E2E_PORT_DEV ?? 5173);

/** Files that open the design showcase, so they run against the dev server. */
const OPEN_FILES = /open\.spec\.ts$/;
/** Landscape/wide layouts (T100): run once in their own project, which sets each size it checks. */
const LANDSCAPE_FILES = /(landscape|talk-fit|game-fit)\.spec\.ts$/;
const DEV_FILES = /(showcase|reduced-motion)\.spec\.ts$|design-screenshots\.screens\.ts$/;
const SUITES = {
  e2e: { all: /\.spec\.ts$/, dev: /(showcase|reduced-motion)\.spec\.ts$/ },
  screens: { all: /\.screens\.ts$/, dev: /design-screenshots\.screens\.ts$/ },
} as const;

/** Lenovo tablet held sideways (T100). Not in VIEWPORTS: only landscape.spec.ts runs here. */
const TABLET_LANDSCAPE = {
  ...devices['Desktop Chrome'],
  viewport: { width: 1280, height: 800 },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 1,
} as const;

const VIEWPORTS = {
  mobile: {
    ...devices['Desktop Chrome'],
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 3,
  },
  tablet: {
    ...devices['Desktop Chrome'],
    viewport: { width: 820, height: 1180 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
  },
} as const;

/**
 * mobile/tablet against the production build, mobile-dev/tablet-dev against the dev server, mobile-open/tablet-open
 * against the limits-OFF build, and (e2e only) tablet-landscape for landscape.spec.ts.
 * `suite` picks the files: *.spec.ts for test:e2e, *.screens.ts for the screenshot script.
 */
export function makeProjects(suite: keyof typeof SUITES): Project[] {
  const { all, dev } = SUITES[suite];
  const landscape: Project[] =
    suite === 'e2e'
      ? [
          {
            name: 'tablet-landscape',
            testMatch: LANDSCAPE_FILES,
            use: { ...TABLET_LANDSCAPE, baseURL: `http://localhost:${PROD_PORT}` },
          },
        ]
      : [];
  return [...landscape, ...Object.entries(VIEWPORTS).flatMap(([name, use]) => [
    {
      name,
      testMatch: all,
      testIgnore: [DEV_FILES, OPEN_FILES, LANDSCAPE_FILES],
      use: { ...use, baseURL: `http://localhost:${PROD_PORT}` },
    },
    ...(suite === 'e2e'
      ? [
          {
            name: `${name}-open`,
            testMatch: OPEN_FILES,
            use: { ...use, baseURL: `http://localhost:${OPEN_PORT}` },
          },
        ]
      : []),
    {
      name: `${name}-dev`,
      testMatch: dev,
      use: { ...use, baseURL: `http://localhost:${DEV_PORT}` },
    },
  ])];
}

export default defineConfig({
  testDir: './e2e',
  outputDir: '../test-results',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['line'], ['html', { open: 'never', outputFolder: '../playwright-report' }]] : 'line',
  use: {
    trace: 'retain-on-failure',
  },
  projects: makeProjects('e2e'),
  webServer: [
    {
      // Limits ON, built into its own folder (like dist-open) so a plain `npm run build` (limits off) never overwrites it.
      command: `VITE_ACCESS_LIMITS=on npx vite build --config web/vite.config.ts --outDir ../dist-e2e && npm run preview -- --outDir ../dist-e2e --port ${PROD_PORT} --strictPort`,
      cwd: '..',
      url: `http://localhost:${PROD_PORT}`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      // Limits OFF, built into its own folder so it never clobbers dist/.
      command: `VITE_ACCESS_LIMITS=off npx vite build --config web/vite.config.ts --outDir ../dist-open && npm run preview -- --outDir ../dist-open --port ${OPEN_PORT} --strictPort`,
      cwd: '..',
      url: `http://localhost:${OPEN_PORT}`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      command: `npm run dev -- --port ${DEV_PORT} --strictPort`,
      cwd: '..',
      url: `http://localhost:${DEV_PORT}/dev/showcase`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
});
