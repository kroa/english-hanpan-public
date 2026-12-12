/**
 * Bundled decor catalog (ADR 0014 1절). The JSON is checked by decorItems.test.ts in CI, so this only narrows its type.
 * lib/ must not import this file (lib/decor.ts takes the catalog as an argument).
 */
import decorJson from './decorItems.json';
import type { DecorCatalogJson, DecorDef, DecorKind } from './decorSchema';

const catalog = decorJson as unknown as DecorCatalogJson;

const KIND_ORDER: readonly DecorKind[] = ['head', 'face', 'neck', 'hand', 'bg', 'furniture', 'wall', 'floor'];

/** Every item, sorted by kind (closet slots, then room kinds) and order. */
export const DECOR_CATALOG: readonly DecorDef[] = [...catalog.items].sort(
  (a, b) => (a.kind === b.kind ? a.order - b.order : KIND_ORDER.indexOf(a.kind) - KIND_ORDER.indexOf(b.kind)),
);
