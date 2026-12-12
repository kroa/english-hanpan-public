/**
 * Bundled PackSource (ADR 0008 section 6). Vite-only (import.meta.glob): lib/ must not import this file.
 * Only catalog.json is in the first-screen bundle; each packs/<id>.json becomes its own lazy chunk.
 */
import catalogJson from './catalog.json';
import type { CatalogJson, Grade, LoadPackResult, PackJson, PackSummary, Word } from './schema';

export interface PackSource {
  /** Sync: the catalog ships in the bundle. Sorted by grade, then order. With a grade: that grade's packs only. */
  listPacks(grade?: Grade): readonly PackSummary[];
  /** Async: a lazy chunk today, possibly the server later. Never throws. */
  loadPack(packId: string): Promise<LoadPackResult>;
}

/** Lazy loaders keyed by module path, e.g. `./packs/g1-animals.json`. */
export type PackLoaders = Readonly<Record<string, () => Promise<unknown>>>;

/**
 * Builds a PackSource from an already validated catalog and pack loaders. Data correctness is enforced
 * by data.test.ts in CI, so this does not re-validate. The bundled source never decides 'locked' (T40 does).
 */
export function createPackSource(catalog: CatalogJson, loaders: PackLoaders): PackSource {
  const packs = [...catalog.packs].sort(
    (a, b) => a.grade - b.grade || a.order - b.order,
  );
  return {
    listPacks(grade) {
      return grade === undefined ? packs : packs.filter((p) => p.grade === grade);
    },
    async loadPack(packId) {
      const summary = packs.find((p) => p.id === packId);
      const load = summary === undefined ? undefined : loaders[`./packs/${summary.id}.json`];
      if (summary === undefined || load === undefined) return { ok: false, reason: 'not_found' };
      let file: PackJson;
      try {
        file = (await load()) as PackJson;
      } catch {
        // Chunk fetch failed (offline, new deploy replaced the chunk).
        return { ok: false, reason: 'unavailable' };
      }
      const words: Word[] = file.words.map((w) => ({ ...w, packId: summary.id, grade: summary.grade, topic: summary.topic }));
      return { ok: true, pack: { ...summary, words } };
    },
  };
}

export function createBundledPackSource(): PackSource {
  const loaders = import.meta.glob('./packs/*.json', { import: 'default' });
  return createPackSource(catalogJson as CatalogJson, loaders);
}
