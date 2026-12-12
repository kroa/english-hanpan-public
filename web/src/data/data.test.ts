/**
 * The data validation script (ADR 0008 section 7): checks the real catalog.json + every packs/*.json.
 * Run alone with `npm run validate:data`.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LISTEN_CONFIG, createListenRound } from '../lib/game/listen';
import { GRADES, type Grade } from '../lib/grade';
import { createSeededRng } from '../lib/random';
import type { PackJson } from './schema';
import { createBundledPackSource } from './source';
import { MIN_PICTURE_WORDS, countPictureWords, validateCatalog } from './validate';

const dataDir = new URL('./', import.meta.url);
const readJson = (relative: string): unknown => JSON.parse(readFileSync(new URL(relative, dataDir), 'utf8'));

const packFiles = readdirSync(new URL('packs/', dataDir)).filter((f) => f.endsWith('.json'));
const packs: Record<string, unknown> = Object.fromEntries(
  packFiles.map((f) => [f.slice(0, -'.json'.length), readJson(`packs/${f}`)]),
);
const retired = existsSync(new URL('retired.json', dataDir)) ? readJson('retired.json') : undefined;

describe('word data (real files)', () => {
  it('passes every schema and cross-file rule', () => {
    const errors = validateCatalog({ catalog: readJson('catalog.json'), packs, retired });
    expect(errors).toEqual([]);
  });

  it('only has .json files in packs/', () => {
    expect(readdirSync(new URL('packs/', dataDir))).toEqual(packFiles);
  });

  it(`gives every pack at least ${MIN_PICTURE_WORDS} picture words (content standard), except the known jobs pack`, () => {
    // g5-jobs: every job emoji except builder and police officer is a ZWJ sequence (not allowed), so it is a
    // spelling/dictation pack (grade-packs-v1.md 3-1). The listen game tops it up from same-grade packs.
    const few = Object.entries(packs)
      .filter(([, pack]) => countPictureWords(pack) < MIN_PICTURE_WORDS)
      .map(([name]) => name);
    expect(few).toEqual(['g5-jobs']);
  });

  // A pack belongs to one grade, so its listen round has exactly that grade's question count.
  // Known short pack: g5-jobs has only 2 picture words (all other job emoji are ZWJ sequences, which are not allowed).
  // The listen game fills a short pack up with same-grade picture words of other packs (createListenRound).
  const SHORT_PACKS = ['g5-jobs'];

  it('knows exactly which packs have fewer own picture words than one listen round of their grade', () => {
    const catalog = readJson('catalog.json') as { packs: { id: string; grade: Grade }[] };
    const short = catalog.packs
      .filter(({ id, grade }) => countPictureWords(packs[id]) < LISTEN_CONFIG[grade].questionCount)
      .map(({ id }) => id);
    expect(short).toEqual(SHORT_PACKS);
  });

  it("can build a full listen round from every pack for its grade, also the short ones (no \"can't open this pack\")", async () => {
    const source = createBundledPackSource();
    for (const grade of GRADES) {
      const loaded = await Promise.all(source.listPacks(grade).map((p) => source.loadPack(p.id)));
      const byPack = loaded.map((r) => {
        if (!r.ok) throw new Error(`load failed: ${r.reason}`);
        return r.pack;
      });
      for (const pack of byPack) {
        const others = byPack.filter((p) => p.id !== pack.id).flatMap((p) => p.words);
        for (let seed = 1; seed <= 5; seed += 1) {
          const round = createListenRound({
            packWords: pack.words,
            otherWords: others,
            config: LISTEN_CONFIG[grade],
            rng: createSeededRng(seed),
          });
          expect({ pack: pack.id, grade, ok: round.ok }).toEqual({ pack: pack.id, grade, ok: true });
          if (round.ok) expect(round.questions).toHaveLength(LISTEN_CONFIG[grade].questionCount);
        }
      }
    }
  });

  it('loads every catalog pack through the bundled source with grade/topic attached', async () => {
    const source = createBundledPackSource();
    const summaries = source.listPacks();
    expect(summaries.map((p) => p.id).sort()).toEqual(Object.keys(packs).sort());
    for (const summary of summaries) {
      const result = await source.loadPack(summary.id);
      if (!result.ok) throw new Error(`${summary.id}: ${result.reason}`);
      expect(result.pack.words.length).toBeGreaterThan(0);
      for (const word of result.pack.words) {
        expect({ packId: word.packId, grade: word.grade, topic: word.topic }).toEqual({
          packId: summary.id,
          grade: summary.grade,
          topic: summary.topic,
        });
      }
    }
  });

  it('has at least one pack per grade 1~6 and lists them sorted by grade, then order', () => {
    const source = createBundledPackSource();
    for (const grade of GRADES) {
      const list = source.listPacks(grade);
      expect(list.length, `grade ${String(grade)}`).toBeGreaterThan(0);
      expect(list.every((p) => p.grade === grade && p.id.startsWith(`g${String(grade)}-`))).toBe(true);
    }
    const all = source.listPacks();
    expect(all.map((p) => p.grade)).toEqual([...all.map((p) => p.grade)].sort((x, y) => x - y));
  });

  it('keeps the old word ids (stars and wrong-answer records follow word ids); only tornado is retired', () => {
    const retiredIds = (retired as { ids: string[] }).ids;
    expect(retiredIds).toEqual(['tornado']);
    const ids = Object.values(packs).flatMap((p) => (p as PackJson).words.map((w) => w.id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ['dog', 'apple', 'subway', 'volcano', 'strawberry', 'scientist', 'hair', 'ice-cream']) expect(ids).toContain(id);
    expect(ids).not.toContain('tornado');
  });

  it('retires the 12 old pack ids and uses none of them (b12-/b34-/b56-)', () => {
    const catalog = readJson('catalog.json') as { schemaVersion: number; packs: { id: string }[] };
    expect(catalog.schemaVersion).toBe(2);
    const retiredPacks = (retired as { packIds: string[] }).packIds;
    expect(retiredPacks).toHaveLength(12);
    expect(retiredPacks.every((id) => /^b(12|34|56)-/.test(id))).toBe(true);
    for (const p of catalog.packs) expect(retiredPacks).not.toContain(p.id);
  });

  it('applies the content edits: no emoji in the jobs pack (ZWJ), same-sound words are not dictation words', () => {
    const jobs = (packs['g5-jobs'] as PackJson).words;
    expect(jobs.filter((w) => w.pictureOk).map((w) => w.id).sort()).toEqual(['builder', 'police-officer']);
    const all = Object.values(packs).flatMap((p) => (p as PackJson).words);
    // no ZWJ sequence anywhere (content standard: single-glyph emoji only)
    expect(all.filter((w) => w.emoji?.includes('\u200d')).map((w) => w.id)).toEqual([]);
    for (const id of ['hair', 'road', 'ice-cream', 'colorful']) expect(all.find((w) => w.id === id)?.dictationOk, id).toBe(false);
  });

  it('every pack sticker points at a different pack of the catalog (ADR 0012 3절)', () => {
    const catalog = readJson('catalog.json') as { packs: { id: string }[] };
    const ids = new Set(catalog.packs.map((p) => p.id));
    const stickers = readJson('stickers.json') as { stickers: { id: string; condition: { kind: string; packId?: string } }[] };
    const packStickers = stickers.stickers.filter((d) => d.condition.kind === 'pack');
    expect(packStickers).toHaveLength(20);
    for (const d of packStickers) expect(ids.has(d.condition.packId ?? ''), `${d.id} -> ${d.condition.packId ?? ''}`).toBe(true);
    expect(new Set(packStickers.map((d) => d.condition.packId)).size).toBe(packStickers.length);
  });
});
