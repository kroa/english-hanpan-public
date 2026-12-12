/**
 * Bundled dictation sentences (ADR 0017 14-3). Vite-only (import.meta.glob): lib/ must not import this file. Nothing is in
 * the first-screen bundle; each grade file is a lazy chunk fetched when a dictation round starts. Never throws.
 */
import type { Grade } from '../lib/grade';
import type { DictationFileJson, LoadSentencesResult } from './dictationSchema';

export interface DictationSource {
  loadSentences(grade: Grade): Promise<LoadSentencesResult>;
}

/** Lazy loaders keyed by module path, e.g. `./dictation/sentences-g3.json`. */
export type SentenceLoaders = Readonly<Record<string, () => Promise<unknown>>>;

/** Builds a DictationSource from loaders whose files dictation.test.ts validates in CI. */
export function createDictationSource(loaders: SentenceLoaders): DictationSource {
  return {
    async loadSentences(grade) {
      const load = loaders[`./dictation/sentences-g${String(grade)}.json`];
      if (load === undefined) return { ok: false, reason: 'not_found' };
      let mod: unknown;
      try {
        mod = await load();
      } catch {
        return { ok: false, reason: 'unavailable' };
      }
      const sentences = (mod as Partial<DictationFileJson> | null)?.sentences;
      if (!Array.isArray(sentences)) return { ok: false, reason: 'unavailable' };
      return { ok: true, sentences: (sentences as readonly DictationFileJson['sentences'][number][]).map((s) => ({ ...s, grade })) };
    },
  };
}

export function createBundledDictationSource(): DictationSource {
  const loaders = import.meta.glob('./dictation/sentences-g*.json', { import: 'default' });
  return createDictationSource(loaders);
}
