import { defineConfig } from '@playwright/test';
import base, { makeProjects } from './playwright.config';

/** Same servers as the main suite, but runs only *.screens.ts files (showcase on dev, app screens on prod). */
export default defineConfig({
  ...base,
  projects: makeProjects('screens'),
  reporter: 'line',
});
