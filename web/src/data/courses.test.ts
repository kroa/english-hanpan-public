import { describe, expect, it } from 'vitest';
import { COURSE_ID_PATTERN, type CourseDef } from './courseSchema';
import { validateCourse, type CourseFiles } from './validateCourse';

const courseJson = import.meta.glob('./courses/*/course.json', { eager: true, import: 'default' });
const unitJson = import.meta.glob('./courses/*/units/*.json', { eager: true, import: 'default' });

function realFiles(): Map<string, CourseFiles> {
  const out = new Map<string, { course: unknown; units: Record<string, unknown> }>();
  for (const [path, data] of Object.entries(courseJson)) {
    const dir = /courses\/([^/]+)\//.exec(path)?.[1] ?? '';
    out.set(dir, { course: data, units: {} });
  }
  for (const [path, data] of Object.entries(unitJson)) {
    const m = /courses\/([^/]+)\/units\/([^/]+)\.json$/.exec(path);
    const entry = m?.[1] === undefined ? undefined : out.get(m[1]);
    if (entry && m?.[2]) entry.units[m[2]] = data;
  }
  return out;
}

const word = (i: number) => ({ id: `w${String(i)}`, en: `word${String.fromCharCode(97 + i)}`, ko: '뜻' });
const sentence = (i: number) => ({ id: `s${String(i)}`, en: `Sentence number ${String.fromCharCode(97 + i)}.`, ko: '문장' });
const unit = (over: Record<string, unknown> = {}) => ({
  id: 'u1',
  courseId: 'c1',
  title: '단원',
  topic: 'topic',
  free: true,
  words: Array.from({ length: 8 }, (_, i) => word(i)),
  sentences: Array.from({ length: 4 }, (_, i) => sentence(i)),
  ...over,
});
const course = (units: unknown[] = [{ id: 'u1', title: '단원', topic: 'topic', free: true }], over: Record<string, unknown> = {}) => ({
  id: 'c1',
  band: 'middle',
  title: '코스',
  units,
  ...over,
});
const rules = (c: unknown, units: Record<string, unknown> = { u1: unit() }) => validateCourse('c1', { course: c, units }).map((e) => e.rule);

describe('bundled course data', () => {
  it('has the three band courses and every file passes the validator', () => {
    const all = realFiles();
    expect([...all.keys()].sort()).toEqual(['adult-daily', 'high-vocab', 'mid-basic']);
    for (const [dir, files] of all) {
      expect(validateCourse(dir, files), dir).toEqual([]);
      expect(COURSE_ID_PATTERN.test(dir)).toBe(true);
    }
  });

  it('every course has at least two units, all free, and every unit file says free:true', () => {
    for (const files of realFiles().values()) {
      const def = files.course as CourseDef;
      expect(def.units.length).toBeGreaterThanOrEqual(6);
      expect(def.units.every((u) => u.free)).toBe(true);
      expect(Object.values(files.units).every((u) => (u as { free: boolean }).free)).toBe(true);
    }
  });
});

describe('validateCourse', () => {
  it('accepts a minimal valid course', () => {
    expect(rules(course())).toEqual([]);
  });

  it('unit count: 0 and 41 are rejected, 40 passes', () => {
    const many = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `u${String(i)}`, title: '단원', topic: 't', free: false }));
    expect(rules(course(many(0)), {})).toContain('unit-count');
    expect(rules(course(many(41)), {})).toContain('unit-count');
    expect(rules(course(many(40)), {})).toEqual([]);
  });

  it('duplicate and malformed unit ids are rejected', () => {
    const dup = [{ id: 'u1', title: 'a', topic: 't', free: true }, { id: 'u1', title: 'b', topic: 't', free: true }];
    expect(rules(course(dup))).toContain('duplicate-unit-id');
    expect(rules(course([{ id: 'U 1', title: 'a', topic: 't', free: true }]))).toContain('invalid-id');
    expect(rules(course([{ id: '__proto__', title: 'a', topic: 't', free: true }]))).toContain('invalid-id');
  });

  it('index and file must agree on free; a free:false unit file never ships', () => {
    expect(rules(course(), { u1: unit({ free: false }) })).toContain('paid-in-public');
    const paidIndex = course([{ id: 'u1', title: '단원', topic: 'topic', free: false }]);
    expect(rules(paidIndex, { u1: unit() })).toContain('paid-in-public');
    expect(rules(paidIndex, {})).toEqual([]); // a paid index entry without a file is normal
  });

  it('a free index entry needs its file, and a file needs an index entry', () => {
    expect(rules(course(), {})).toContain('unit-file-missing');
    expect(rules(course(), { u1: unit(), u9: unit({ id: 'u9' }) })).toContain('unit-file-orphan');
  });

  it('word count 8..12 and sentence count 4..6 (7, 13, 3, 7 rejected)', () => {
    const words = (n: number) => Array.from({ length: n }, (_, i) => word(i));
    const sentences = (n: number) => Array.from({ length: n }, (_, i) => sentence(i));
    expect(rules(course(), { u1: unit({ words: words(7) }) })).toContain('word-count');
    expect(rules(course(), { u1: unit({ words: words(13) }) })).toContain('word-count');
    expect(rules(course(), { u1: unit({ words: words(12) }) })).toEqual([]);
    expect(rules(course(), { u1: unit({ sentences: sentences(3) }) })).toContain('sentence-count');
    expect(rules(course(), { u1: unit({ sentences: sentences(7) }) })).toContain('sentence-count');
    expect(rules(course(), { u1: unit({ sentences: sentences(6) }) })).toEqual([]);
  });

  it('rejects duplicate ids, duplicate words, bad emoji, bad text and unknown keys', () => {
    const w = (over: Record<string, unknown>) => unit({ words: [...Array.from({ length: 7 }, (_, i) => word(i)), { ...word(7), ...over }] });
    expect(rules(course(), { u1: w({ id: 'w0' }) })).toContain('duplicate-item-id');
    expect(rules(course(), { u1: w({ en: 'worda' }) })).toContain('duplicate-word');
    expect(rules(course(), { u1: w({ emoji: 'ab' }) })).toContain('invalid-emoji');
    expect(rules(course(), { u1: w({ en: 'bad<script>' }) })).toContain('invalid-en');
    expect(rules(course(), { u1: w({ ko: '' }) })).toContain('invalid-ko');
    expect(rules(course(), { u1: unit({ extra: 1 }) })).toContain('unknown-key');
  });

  it('example sentences come as a pair and are checked', () => {
    const w = (over: Record<string, unknown>) => unit({ words: [...Array.from({ length: 7 }, (_, i) => word(i)), { ...word(7), ...over }] });
    expect(rules(course(), { u1: w({ exampleEn: 'I like it.', exampleKo: '좋아.' }) })).toEqual([]);
    expect(rules(course(), { u1: w({ exampleEn: 'I like it.' }) })).toContain('invalid-example');
    expect(rules(course(), { u1: w({ exampleEn: '<b>', exampleKo: '좋아.' }) })).toContain('invalid-example');
  });

  it('talkSceneId is optional; a malformed one is rejected', () => {
    expect(rules(course(), { u1: unit({ talkSceneId: 'teen-mb-u1-classroom' }) })).toEqual([]);
    expect(rules(course(), { u1: unit({ talkSceneId: 'Bad Id' }) })).toContain('invalid-talk-scene');
  });

  it('rejects a wrong band, a course id that differs from its folder, and a non-object', () => {
    expect(rules(course(undefined, { band: 'elem-1' }))).toContain('invalid-band');
    expect(rules(course(undefined, { id: 'other' }))).toContain('course-id-mismatch');
    expect(rules(null)).toEqual(['invalid-shape']);
  });
});
