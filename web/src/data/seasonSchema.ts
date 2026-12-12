/**
 * Season catalog types (docs/adr/0016-decorate-v2.md 2-3절). Types and the id pattern only: no runtime logic here.
 */

/** Permanent season id, unique across the catalog; never renamed or reused. */
export const SEASON_ID_PATTERN = /^[a-z0-9-]{1,32}$/;

export interface SeasonDef {
  readonly id: string;
  /** First KST day (`YYYY-MM-DD`) when study days count toward this season. */
  readonly start: string;
  /** Last KST day (`YYYY-MM-DD`) to show the home season gift line (UI only; earning continues after). */
  readonly showUntil: string;
}

export interface SeasonCatalogJson {
  readonly schemaVersion: 1;
  readonly seasons: readonly SeasonDef[];
}
