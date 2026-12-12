/**
 * The conversation-data validation script (ADR 0010 4절): checks the real talk/catalog.json + every
 * talk/scenes/*.json against the real word data. Part of `npm run test` and `npm run validate:data`.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FREE_TALK_IDS, TASTER_TALK_ID } from '../lib/access/talk';
import { GRADES, type Grade } from '../lib/grade';
import { createSeededRng } from '../lib/random';
import { MONGLE_LINE } from '../lib/soundCheck';
import { MAX_ATTEMPTS, allPaths, createTalkState, practiceLine, talkOutcome, talkReducer, type TalkAction } from '../lib/talk/scene';
import type { CatalogJson, PackJson } from './schema';
import { createBundledTalkSource } from './talkSource';
import { TALK_MIN_UNIQUE_WORDS, validateTalk, type TalkWordRef } from './validateTalk';

const dataDir = new URL('./', import.meta.url);
const readJson = (relative: string): unknown => JSON.parse(readFileSync(new URL(relative, dataDir), 'utf8'));

const sceneFiles = readdirSync(new URL('talk/scenes/', dataDir));
const scenes: Record<string, unknown> = Object.fromEntries(
  sceneFiles.filter((f) => f.endsWith('.json')).map((f) => [f.slice(0, -'.json'.length), readJson(`talk/scenes/${f}`)]),
);
const wordCatalog = readJson('catalog.json') as CatalogJson;
const words: TalkWordRef[] = wordCatalog.packs.flatMap((p) =>
  (readJson(`packs/${p.id}.json`) as PackJson).words.map((w) => ({ id: w.id, word: w.word, grade: p.grade })),
);

describe('conversation data (real files)', () => {
  const result = validateTalk({ catalog: readJson('talk/catalog.json'), scenes }, words);

  it('passes every schema, graph, grade and word rule', () => {
    expect(result.errors).toEqual([]);
  });

  it('only has .json files in talk/scenes/', () => {
    expect(sceneFiles.every((f) => f.endsWith('.json'))).toBe(true);
  });

  it(`reports the unique word total (warning until ${TALK_MIN_UNIQUE_WORDS}, enforced after 18 scenes)`, () => {
    expect(result.uniqueWords).toBeGreaterThan(0);
    if (result.uniqueWordsShort) {
      console.info(`talk: ${result.uniqueWords} unique words (release target ${TALK_MIN_UNIQUE_WORDS})`);
    }
  });

  it('the free taster exists in the catalog', async () => {
    const source = createBundledTalkSource();
    for (const id of FREE_TALK_IDS) expect(source.listScenes().some((s) => s.id === id)).toBe(true);
    const loaded = await source.loadScene(TASTER_TALK_ID);
    expect(loaded.ok).toBe(true);
    expect(await source.loadScene('g3-nope')).toEqual({ ok: false, reason: 'not_found' });
  });

  it('lists the 42 scenes (7 per grade) by grade; a child sees the same mood group at or below their grade, own grade first', () => {
    const source = createBundledTalkSource();
    expect(source.listScenes().map((s) => s.grade)).toEqual([
      ...Array<number>(7).fill(1),
      ...Array<number>(7).fill(2),
      ...Array<number>(7).fill(3),
      ...Array<number>(7).fill(4),
      ...Array<number>(7).fill(5),
      ...Array<number>(7).fill(6),
    ]);
    const ids = (g: Grade) => source.listScenes(g).map((s) => s.id);
    const g1 = ['g1-greeting', 'g1-colors', 'g1-farm', 'g1-zoo', 'g1-night', 'g1-pets', 'g1-garden'];
    const g2 = ['g2-body', 'g2-food', 'g2-family', 'g2-move', 'g2-room', 'g2-can', 'g2-kitchen'];
    const g3 = ['g3-hello', 'g3-weather', 'g3-classroom', 'g3-birthday', 'g3-picnic', 'g3-snow', 'g3-art'];
    const g4 = ['g4-shop', 'g4-library', 'g4-hospital', 'g4-restaurant', 'g4-sports', 'g4-street', 'g4-hotel'];
    const g5 = ['g5-directions', 'g5-airport', 'g5-jobday', 'g5-camping', 'g5-museum', 'g5-bike', 'g5-bake'];
    const g6 = ['g6-hobby', 'g6-space', 'g6-lab', 'g6-nature', 'g6-health', 'g6-forecast', 'g6-island'];
    expect(ids(1)).toEqual(g1);
    expect(ids(2)).toEqual([...g2, ...g1]);
    expect(ids(3)).toEqual(g3);
    expect(ids(4)).toEqual([...g4, ...g3]);
    expect(ids(5)).toEqual(g5);
    expect(ids(6)).toEqual([...g6, ...g5]);
  });

  it('every grade 1~6 has at least one scene (grade-levels.md 기획 확인 4)', () => {
    const source = createBundledTalkSource();
    for (const grade of GRADES) expect(source.listScenes(grade).length, `grade ${String(grade)}`).toBeGreaterThan(0);
  });

  it('sample 01 plays end to end: 3 turns, 3 practice lines, the 4 pack words', async () => {
    const loaded = await createBundledTalkSource().loadScene('g3-hello');
    if (!loaded.ok) throw new Error(loaded.reason);
    const { scene } = loaded;
    expect(scene.grade).toBe(3);
    let state = createTalkState(scene, createSeededRng(3));
    const steps: TalkAction[] = [{ type: 'start' }];
    for (const turn of scene.turns) {
      if (turn.kind !== 'single') throw new Error('sample 01 has single turns only');
      steps.push({ type: 'choose', choiceId: turn.answer.id }, { type: 'next' });
    }
    state = steps.reduce(talkReducer, state);
    expect(state.phase).toBe('practice');
    expect([0, 1, 2].map((i) => practiceLine(state, i)?.en)).toEqual([
      'Nice to meet you, too!',
      "I'm good, thank you.",
      'See you, Mongle!',
    ]);
    state = [{ type: 'practiced' }, { type: 'practiced' }, { type: 'practiced' }].reduce(
      (s, a) => talkReducer(s, a as TalkAction),
      state,
    );
    const outcome = talkOutcome(state);
    expect(outcome?.stars).toBe(3);
    expect([...(outcome?.wordIds ?? [])].sort()).toEqual(['apple', 'dog', 'milk', 'sunny']);
  });
});

describe('all 42 scenes play end to end (reducer)', () => {
  const source = createBundledTalkSource();
  const metas = source.listScenes();

  it('has 42 scenes', () => {
    expect(metas).toHaveLength(42);
  });

  it.each(metas.map((m) => [m.id] as const))('%s: every path reaches done with 3 stars; all-wrong taps still reach done', async (id) => {
    const loaded = await source.loadScene(id);
    if (!loaded.ok) throw new Error(loaded.reason);
    const { scene } = loaded;
    const result = allPaths(scene);
    if (!result.ok) throw new Error(result.reason);
    expect(result.paths.length).toBeGreaterThan(0);
    for (const path of result.paths) {
      let state = talkReducer(createTalkState(scene, createSeededRng(7)), { type: 'start' });
      for (const step of path) {
        expect(state.phase, `${id} turn ${step.turnId}`).toBe('turn');
        expect(state.turnId).toBe(step.turnId);
        state = talkReducer(talkReducer(state, { type: 'choose', choiceId: step.choiceId }), { type: 'next' });
      }
      expect(state.phase, id).toBe('practice');
      for (let i = 0; i < scene.practice.length; i++) {
        expect(practiceLine(state, i), `${id} practice ${String(i)}`).not.toBeNull();
        state = talkReducer(state, { type: 'practiced' });
      }
      expect(state.phase).toBe('done');
      expect(talkOutcome(state)?.stars, id).toBe(3);
    }
    // wrong taps first: no turn is answered on the first try and the scene still finishes
    let state = talkReducer(createTalkState(scene, createSeededRng(7)), { type: 'start' });
    for (let guard = 0; state.phase === 'turn' && guard < 20; guard++) {
      const turn = scene.turns.find((t) => t.id === state.turnId);
      if (!turn) throw new Error('missing turn');
      if (turn.kind === 'single') {
        for (const w of turn.wrong.slice(0, MAX_ATTEMPTS)) state = talkReducer(state, { type: 'choose', choiceId: w.id });
        // a 2-choice turn has one wrong tap only: the answer is still picked, but no longer on the first try
        state = talkReducer(state, { type: 'choose', choiceId: turn.answer.id });
      } else {
        state = talkReducer(state, { type: 'choose', choiceId: turn.choices[0]?.id ?? '' });
      }
      state = talkReducer(state, { type: 'next' });
    }
    expect(state.phase, id).toBe('practice');
    for (let i = 0; i < scene.practice.length; i++) state = talkReducer(state, { type: 'skip' });
    expect(state.phase).toBe('done');
    expect(talkOutcome(state)?.stars, id).toBeLessThan(3);
  });
});

describe('T117 sound-check latency sentence', () => {
  it('MONGLE_LINE is a real Mongle line in the bundled scripts', () => {
    const all = readdirSync(new URL('./talk/scenes/', import.meta.url)).map((f) =>
      readFileSync(new URL(`./talk/scenes/${f}`, import.meta.url), 'utf8'),
    );
    expect(all.some((t) => t.includes(`"en": ${JSON.stringify(MONGLE_LINE)}`))).toBe(true);
  });
});
