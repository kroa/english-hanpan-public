/**
 * Bundled season catalog (ADR 0016 2-3절). Checked by seasons.test.ts in CI.
 * lib/ must not import this file (functions take seasons as an argument).
 */
import seasonsJson from './seasons.json';
import type { SeasonCatalogJson, SeasonDef } from './seasonSchema';

const catalog = seasonsJson as unknown as SeasonCatalogJson;

export const SEASONS: readonly SeasonDef[] = catalog.seasons;
