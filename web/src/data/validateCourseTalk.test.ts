/** Course conversation data (ADR 0022): the 18 real scenes plus boundary tests for every rule of validateCourseTalk. */
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SCENE_ID_PATTERN, COURSE_SCENE_ID_PATTERN, isTalkSceneId } from './talkSchema';
import { BANNED_EN, BANNED_KO } from './talk/course/banned';
import { COURSE_TALK_RULE, hasBannedEn, validateCourseTalk, type CourseTalkRuleId } from './validateCourseTalk';

const dataDir = new URL('./', import.meta.url);
const readJson = (relative: string): unknown => JSON.parse(readFileSync(new URL(relative, dataDir), 'utf8'));
const sceneFiles = readdirSync(new URL('talk/course/scenes/', dataDir)).filter((f) => f.endsWith('.json'));
const realScenes: Record<string, unknown> = Object.fromEntries(sceneFiles.map((f) => [f.slice(0, -5), readJson(`talk/course/scenes/${f}`)]));
interface L { en: string; ko: string; wordIds?: string[] }
interface A { id: string; line: L; reply: L; next: string }
interface W { id: string; line: L }
interface P { id: string; turnId: string }
interface T { id: string; mongle: L; answer: A; wrong: W[] & { 0: W; 1: W }; choices: A[] & { 0: A; 1: A; 2: A } }
interface S { start: string; turns: T[] & { 0: T; 1: T; 2: T; 3: T }; practice: P[] & { 0: P; 1: P } }
interface I { scenes: { id: string; courseId: string; unitId: string; mongleRole: string }[] }
const realIndex = readJson('talk/course/index.json') as I;

const unitTalkIds: string[] = [];
for (const course of readdirSync(new URL('courses/', dataDir))) {
  for (const f of readdirSync(new URL(`courses/${course}/units/`, dataDir))) {
    const unit = readJson(`courses/${course}/units/${f}`) as { talkSceneId?: string };
    if (unit.talkSceneId !== undefined) unitTalkIds.push(unit.talkSceneId);
  }
}

describe('course conversation data (real files)', () => {
  it('has 18 scenes that pass every rule, and every unit link is listed', () => {
    expect(validateCourseTalk({ index: realIndex, scenes: realScenes, unitTalkSceneIds: unitTalkIds })).toEqual([]);
    expect(sceneFiles).toHaveLength(18);
    expect([...unitTalkIds].sort()).toEqual(realIndex.scenes.map((s) => s.id).sort());
  });
  it('index entries match unit files (course and unit)', () => {
    for (const s of realIndex.scenes) {
      const unit = readJson(`courses/${s.courseId}/units/${s.unitId}.json`) as { talkSceneId?: string };
      expect(unit.talkSceneId).toBe(s.id);
    }
  });
});

/* ---------- boundary tests on a cloned real scene ---------- */

const ID = 'course-mb-u1-classroom';
type Mut = (scene: S, index: I) => void;
function run(mut: Mut, opts: Parameters<typeof validateCourseTalk>[1] = {}): CourseTalkRuleId[] {
  const scene = structuredClone(realScenes[ID]) as S;
  const index = structuredClone(realIndex);
  mut(scene, index);
  return validateCourseTalk({ index, scenes: { ...realScenes, [ID]: scene }, unitTalkSceneIds: unitTalkIds }, opts).map((e) => e.rule);
}
const words = (n: number) => Array.from({ length: n }, () => 'a').join(' ');
const chars = (n: number) => 'a'.repeat(n);
const kos = (n: number) => '가'.repeat(n);

describe('validateCourseTalk boundaries', () => {
  it('baseline passes', () => {
    expect(run(() => undefined)).toEqual([]);
  });
  it('en words: 13/14 pass, 15 fails', () => {
    for (const n of [13, 14]) expect(run((s) => { s.turns[0].mongle.en = words(n); })).toEqual([]);
    expect(run((s) => { s.turns[0].mongle.en = words(15); })).toEqual(['too-many-words']);
  });
  it('en chars: 59/60 pass, 61 fails', () => {
    for (const n of [59, 60]) expect(run((s) => { s.turns[0].mongle.en = chars(n); })).toEqual([]);
    expect(run((s) => { s.turns[0].mongle.en = chars(61); })).toEqual(['en-too-long']);
  });
  it('ko chars: 39/40 pass, 41 fails, empty fails', () => {
    for (const n of [39, 40]) expect(run((s) => { s.turns[0].mongle.ko = kos(n); })).toEqual([]);
    expect(run((s) => { s.turns[0].mongle.ko = kos(41); })).toEqual(['invalid-ko']);
    expect(run((s) => { s.turns[0].mongle.ko = ''; })).toEqual(['invalid-ko']);
  });
  it('en allowed characters', () => {
    for (const bad of ['Hi 😀', 'Hi; there', '안녕 hi', 'Hi_there']) expect(run((s) => { s.turns[0].mongle.en = bad; })).toEqual(['invalid-en']);
    expect(run((s) => { s.turns[0].mongle.en = "It's 5, OK? Yes! Well-done."; })).toEqual([]);
  });
  it('wordIds are rejected', () => {
    expect(run((s) => { s.turns[0].mongle.wordIds = ['x']; })).toEqual(['course-unexpected-wordids']);
  });
  it('turn count 3 and 5 fail', () => {
    expect(run((s) => { s.turns.pop(); })).toContain('turn-count');
    expect(run((s) => { s.turns.push(structuredClone(s.turns[0])); })).toContain('turn-count');
  });
  it('single wrong count 1 and 3 fail, open choices 2 and 4 fail', () => {
    expect(run((s) => { s.turns[0].wrong.pop(); })).toEqual(['wrong-count']);
    expect(run((s) => { s.turns[0].wrong.push({ id: 't1-w3', line: { en: 'Extra line', ko: '추가' } }); })).toEqual(['wrong-count']);
    expect(run((s) => { s.turns[1].choices.pop(); })).toEqual(['choice-count']);
    expect(run((s) => { s.turns[1].choices.push({ ...structuredClone(s.turns[1].choices[0]), id: 't2-d', line: { en: 'Another one', ko: '다른 것' } }); })).toContain('choice-count');
  });
  it('turn kinds must be single, open, single, single', () => {
    expect(run((s) => { [s.turns[0], s.turns[1]] = [s.turns[1], s.turns[0]]; s.start = s.turns[0].id; })).toContain('turn-kind');
  });
  it('a branch fails', () => {
    expect(run((s) => { s.turns[1].choices[0].next = 't4'; })).toEqual(expect.arrayContaining(['too-many-branches']));
  });
  it('path of 3 turns fails; last turn must end', () => {
    expect(run((s) => { s.turns[0].answer.next = 't3'; })).toEqual(expect.arrayContaining(['path-length']));
    expect(run((s) => { s.turns[3].answer.next = 't1'; })).toEqual(expect.arrayContaining(['cycle']));
  });
  it('wrong choice with the same en as the answer fails; same ko is allowed', () => {
    expect(run((s) => { s.turns[0].wrong[0].line.en = s.turns[0].answer.line.en; })).toContain('wrong-equals-answer');
    expect(run((s) => { s.turns[0].wrong[0].line.ko = s.turns[0].answer.line.ko; })).toEqual([]);
  });
  it('practice must be 3 and point at a real turn, ids unique across scenes', () => {
    expect(run((s) => { s.practice.pop(); })).toEqual(['practice-count']);
    expect(run((s) => { s.practice.push({ id: 'p4', turnId: 't4' }); })).toContain('practice-count');
    expect(run((s) => { s.practice[0].turnId = 't9'; })).toContain('practice-turn');
    expect(run((s) => { s.practice[0].id = 'duplicate'; s.practice[1].id = 'duplicate'; })).toContain('duplicate-practice');
  });
  it('banned words are caught in mongle, choice and reply lines, en and ko', () => {
    for (const where of ['mongle', 'answer', 'wrong', 'reply'] as const) {
      const set = (s: S, key: 'en' | 'ko', v: string) => {
        const t = s.turns[0];
        const line = where === 'mongle' ? t.mongle : where === 'answer' ? t.answer.line : where === 'wrong' ? t.wrong[0].line : t.answer.reply;
        line[key] = v;
      };
      expect(run((s) => { set(s, 'en', 'I will kill it'); })).toEqual(['banned-word']);
      expect(run((s) => { set(s, 'ko', '우리 연애 할래'); })).toEqual(['banned-word']);
    }
  });
  it('banned English matches whole words only, ignoring case', () => {
    expect(hasBannedEn('Skill is key', ['kill'])).toBe(false);
    expect(hasBannedEn('The article has a date.', BANNED_EN)).toBe(false);
    expect(hasBannedEn('KILL it', ['kill'])).toBe(true);
    expect(hasBannedEn('He is a girlfriend', BANNED_EN)).toBe(true);
    expect(BANNED_EN.length).toBeGreaterThan(0);
    expect(BANNED_KO.length).toBeGreaterThan(0);
  });
  it('an empty banned list fails', () => {
    expect(run(() => undefined, { bannedEn: [] })).toEqual(['banned-list-empty']);
    expect(run(() => undefined, { bannedKo: [] })).toEqual(['banned-list-empty']);
  });
  it('Mongle role: adult must be staff or colleague; other courses accept any listed role', () => {
    const adIndex = (role: string): Mut => (_s, index) => {
      const ad = index.scenes.find((x) => x.id.startsWith('course-ad-u1'));
      if (ad) ad.mongleRole = role;
    };
    expect(run(adIndex('student'))).toEqual(['adult-role']);
    expect(run(adIndex('friend'))).toEqual(['adult-role']);
    expect(run(adIndex('staff'))).toEqual([]);
    expect(run(adIndex('colleague'))).toEqual([]);
    expect(run((_s, index) => { const last = index.scenes.at(-1); if (last) last.mongleRole = 'staff'; })).toEqual([]);
    expect(run((_s, index) => { const first = index.scenes[0]; if (first) first.mongleRole = 'teacher'; })).toEqual(['invalid-role']);
  });
  it('ids: pattern edge cases, and the two patterns never overlap', () => {
    for (const bad of ['course-xx-u1-a', 'course-mb-u0-a', 'course-mb-u100-a', 'course-mb-u1-', 'course-mb-u1-A', 'g1-farm-x']) expect(COURSE_SCENE_ID_PATTERN.test(bad)).toBe(false);
    for (const good of ['course-mb-u1-a', 'course-hv-u99-a-b', 'course-ad-u10-x1']) expect(COURSE_SCENE_ID_PATTERN.test(good)).toBe(true);
    expect(COURSE_SCENE_ID_PATTERN.test('g1-farm')).toBe(false);
    expect(SCENE_ID_PATTERN.test('course-mb-u1-classroom')).toBe(false);
    expect(isTalkSceneId('g1-farm')).toBe(true);
    expect(isTalkSceneId('course-mb-u1-classroom')).toBe(true);
    expect(isTalkSceneId('course-xx-u1-a')).toBe(false);
  });
  it('index: wrong id format, course mismatch, count, file missing/orphan, unit link unlisted', () => {
    expect(run((_s, i) => { const first = i.scenes[0]; if (first) first.id = 'course-xx-u1-a'; })).toEqual(expect.arrayContaining(['scene-id-format', 'scene-file-missing']));
    expect(run((_s, i) => { const m = i.scenes.find((x) => x.id === ID); if (m) m.courseId = 'high-vocab'; })).toEqual(['scene-id-course-mismatch']);
    expect(run((_s, i) => { i.scenes.pop(); })).toEqual(expect.arrayContaining(['scene-count', 'scene-file-orphan', 'talk-scene-unlisted']));
    expect(run((_s, i) => { const first = i.scenes[0]; if (first) i.scenes.push({ ...first }); })).toEqual(expect.arrayContaining(['scene-count', 'duplicate-scene-id']));
    expect(COURSE_TALK_RULE.scenes).toBe(18);
  });
});

describe('course scene sources and exposure', () => {
  it('the elementary list never contains a course scene, for any grade', async () => {
    const { createBundledTalkSource } = await import('./talkSource');
    const talks = createBundledTalkSource();
    for (const g of [undefined, 1, 2, 3, 4, 5, 6] as const) {
      expect(talks.listScenes(g).filter((s) => s.id.startsWith('course-'))).toEqual([]);
    }
    expect((await talks.loadScene('course-mb-u1-classroom')).ok).toBe(false);
  });
  it('loads all 18 course scenes as playable scenes; unknown ids are not_found', async () => {
    const { createBundledCourseTalkSource } = await import('./courseTalkSource');
    const src = createBundledCourseTalkSource();
    expect(src.listScenes()).toHaveLength(18);
    for (const m of src.listScenes()) {
      const r = await src.loadScene(m.id);
      expect(r.ok && r.scene.turns.length).toBe(4);
    }
    expect(await src.loadScene('course-mb-u9-nope')).toEqual({ ok: false, reason: 'not_found' });
  });
  it('course scenes are outside the free-scene limit, elementary ones are not', async () => {
    const { isTalkAvailable } = await import('../lib/access/talkOpen');
    expect(isTalkAvailable('course-ad-u1-airport', true)).toBe(true);
    expect(isTalkAvailable('g6-nonexistent', true)).toBe(false);
  });
});
