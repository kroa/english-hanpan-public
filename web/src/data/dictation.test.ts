/**
 * The sentence-dictation data check (ADR 0017 14-3): validates the real dictation/*.json against the real word, pack,
 * retired and conversation data. Part of `npm run test` and `npm run validate:data`; the content team reads its messages.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FREE_PACK_IDS } from '../lib/access/packs';
import { GRADES, type Grade } from '../lib/grade';
import type { CatalogJson, PackJson, RetiredJson } from './schema';
import type { DictationFileJson } from './dictationSchema';
import { createDictationSource } from './dictationSource';
import { validateDictation, type DictationWordRef } from './validateDictation';

const dataDir = new URL('./', import.meta.url);
const readJson = (relative: string): unknown => JSON.parse(readFileSync(new URL(relative, dataDir), 'utf8'));

const dictationFiles = readdirSync(new URL('dictation/', dataDir));
const files: Record<string, unknown> = Object.fromEntries(
  dictationFiles.filter((f) => f.startsWith('sentences-') && f.endsWith('.json')).map((f) => [f.slice(0, -'.json'.length), readJson(`dictation/${f}`)]),
);
const catalog = readJson('catalog.json') as CatalogJson;
const words: DictationWordRef[] = catalog.packs.flatMap((p) =>
  (readJson(`packs/${p.id}.json`) as PackJson).words.map((w) => ({ id: w.id, word: w.word, packId: p.id, dictationOk: w.dictationOk })),
);
const sceneFiles = readdirSync(new URL('talk/scenes/', dataDir)).filter((f) => f.endsWith('.json'));
const talkTurns = new Map(
  sceneFiles.map((f) => {
    const scene = readJson(`talk/scenes/${f}`) as { sceneId: string; turns: { id: string }[] };
    return [scene.sceneId, new Set(scene.turns.map((t) => t.id))] as const;
  }),
);

describe('sentence dictation data (real files)', () => {
  const result = validateDictation(
    { files, lexicon: readJson('dictation/lexicon.json') },
    {
      words,
      packs: new Map(catalog.packs.map((p) => [p.id, p.grade])),
      retiredIds: (readJson('retired.json') as RetiredJson).ids,
      talkTurns,
      freePackIds: FREE_PACK_IDS,
    },
  );

  it('passes every schema, sound, link and count rule', () => {
    expect(result.errors).toEqual([]);
  });

  it('only has the lexicon and the six grade files in dictation/', () => {
    expect([...dictationFiles].sort()).toEqual(['lexicon.json', ...GRADES.map((g) => `sentences-g${String(g)}.json`)]);
  });

  it('every sentence id is unique across grades (D11)', () => {
    const ids = Object.values(files).flatMap((f) => (f as DictationFileJson).sentences.map((s) => s.id));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('the bundled loader serves every grade file with its grade attached', async () => {
    const source = createDictationSource(
      Object.fromEntries(GRADES.map((g) => [`./dictation/sentences-g${String(g)}.json`, () => Promise.resolve(files[`sentences-g${String(g)}`])])),
    );
    for (const grade of GRADES) {
      const loaded = await source.loadSentences(grade);
      expect(loaded.ok).toBe(true);
      if (loaded.ok) expect(loaded.sentences.every((s) => s.grade === (grade satisfies Grade))).toBe(true);
    }
  });
});
