import { describe, expect, it } from 'vitest';
import {
  MEANING_MAX_LENGTH,
  countPictureWords,
  isIsoDate,
  isSingleEmoji,
  isValidMeaning,
  validateCatalog,
  type DataSet,
  type ValidationError,
  type ValidationRule,
} from './validate';

type Obj = Record<string, unknown>;

const word = (id: string, emoji: string, extra: Obj = {}): Obj => ({
  id,
  word: id,
  meaningKo: `뜻${id}`,
  pos: 'noun',
  difficulty: 1,
  emoji,
  pictureOk: true,
  dictationOk: true,
  ...extra,
});

const meta = (id: string, grade: unknown, order = 1, extra: Obj = {}): Obj => ({
  id,
  grade,
  topic: 'animals',
  titleKo: '동물 친구',
  titleEn: 'Animals',
  icon: '🐶',
  order,
  addedAt: '2026-11-21',
  ...extra,
});

/** A valid two-pack data set; each test breaks exactly one thing. */
function base(): { catalog: Obj & { packs: Obj[] }; packs: Record<string, Obj & { words: Obj[] }> } {
  return {
    catalog: { schemaVersion: 2, packs: [meta('g1-animals', 1), meta('g1-farm', 1, 2, { topic: 'farm' })] },
    packs: {
      'g1-animals': {
        schemaVersion: 1,
        packId: 'g1-animals',
        words: [word('dog', '🐶'), word('cat', '🐱'), word('bird', '🐦'), word('fish', '🐟')],
      },
      'g1-farm': { schemaVersion: 1, packId: 'g1-farm', words: [word('cow', '🐮'), word('pig', '🐷')] },
    },
  };
}

const run = (data: DataSet): readonly ValidationError[] => validateCatalog(data);
const rules = (data: DataSet): ValidationRule[] => run(data).map((e) => e.rule);
const firstWord = (d: ReturnType<typeof base>): Obj => d.packs['g1-animals']?.words[0] as Obj;
const firstMeta = (d: ReturnType<typeof base>): Obj => d.catalog.packs[0] as Obj;

describe('validateCatalog: valid data', () => {
  it('returns no errors for a valid set', () => {
    expect(run(base())).toEqual([]);
  });

  it('accepts every optional field when well-formed', () => {
    const d = base();
    Object.assign(firstMeta(d), { season: 'winter-2026' });
    Object.assign(firstWord(d), { exampleEn: 'I have a dog.', exampleKo: '나는 개가 있어요.', distractors: ['cat', 'cow'] });
    d.packs['g1-animals']?.words.push(
      word('Monday', '📅', { id: 'monday', pos: 'noun' }),
      word('ice cream', '🍦', { id: 'ice-cream' }),
      word("o'clock", '🕐', { id: 'oclock', pos: 'adverb', difficulty: 3, dictationOk: false }),
      { id: 'run', word: 'run', meaningKo: '달리다', pos: 'verb', difficulty: 1, pictureOk: false, dictationOk: true },
    );
    expect(run({ ...d, retired: { ids: ['old-word'] } })).toEqual([]);
  });

  it('allows homographs with different meanings (orange-fruit / orange-color)', () => {
    const d = base();
    d.packs['g1-farm']?.words.push(
      word('orange', '🍊', { id: 'orange-fruit', meaningKo: '오렌지' }),
      word('orange', '🟠', { id: 'orange-color', meaningKo: '주황색' }),
    );
    expect(run(d)).toEqual([]);
  });

  it('collects every error instead of stopping at the first one', () => {
    const d = base();
    firstWord(d).pos = 'noun-ish';
    firstWord(d).difficulty = 4;
    firstMeta(d).grade = 7;
    expect(rules(d)).toEqual(['invalid-enum', 'invalid-enum', 'invalid-enum']);
  });
});

describe('validateCatalog: schemaVersion and shape', () => {
  it.each([0, 1, 3, '2', undefined])('rejects catalog schemaVersion %s', (v) => {
    const d = base();
    if (v === undefined) delete d.catalog.schemaVersion;
    else d.catalog.schemaVersion = v;
    expect(rules(d)).toEqual([v === undefined ? 'missing-field' : 'schema-version']);
  });

  it('rejects a pack file with an unsupported schemaVersion', () => {
    const d = base();
    (d.packs['g1-farm'] as Obj).schemaVersion = 2; // packs stay on 1 (only catalog.json moved to 2)
    expect(run(d)).toEqual([{ file: 'packs/g1-farm.json', id: null, rule: 'schema-version' }]);
  });

  it.each([null, [], 'catalog', 3])('rejects a non-object catalog (%s) and reports the pack files as orphans', (c) => {
    expect(rules({ catalog: c, packs: base().packs })).toEqual(['invalid-shape', 'pack-file-orphan', 'pack-file-orphan']);
  });

  it('rejects catalog.packs that is not an array', () => {
    const d = base();
    d.catalog.packs = {} as unknown as Obj[];
    expect(rules({ catalog: d.catalog, packs: {} })).toEqual(['invalid-type']);
  });

  it('rejects a pack entry or word that is not an object', () => {
    const d = base();
    d.catalog.packs.push('g1-x' as unknown as Obj);
    d.packs['g1-farm']?.words.push(42 as unknown as Obj);
    expect(run(d)).toEqual([
      { file: 'catalog.json', id: 'packs[2]', rule: 'invalid-shape' },
      { file: 'packs/g1-farm.json', id: 'words[2]', rule: 'invalid-shape' },
    ]);
  });

  it('rejects a pack file that is not an object, or words that is not an array', () => {
    const d = base();
    (d.packs as Record<string, unknown>)['g1-farm'] = [];
    (d.packs['g1-animals'] as Obj).words = 'dog';
    expect(run(d)).toEqual([
      { file: 'packs/g1-animals.json', id: 'words', rule: 'invalid-type' },
      { file: 'packs/g1-farm.json', id: null, rule: 'invalid-shape' },
    ]);
  });

  it('rejects unknown keys at every level (typo guard)', () => {
    const d = base();
    d.catalog.version = 1;
    firstMeta(d).tier = 'free';
    (d.packs['g1-farm'] as Obj).meta = {};
    firstWord(d).meaning_ko = '개';
    expect(run(d)).toEqual([
      { file: 'catalog.json', id: 'version', rule: 'unknown-key' },
      { file: 'catalog.json', id: 'g1-animals.tier', rule: 'unknown-key' },
      { file: 'packs/g1-animals.json', id: 'dog.meaning_ko', rule: 'unknown-key' },
      { file: 'packs/g1-farm.json', id: 'meta', rule: 'unknown-key' },
    ]);
  });
});

describe('validateCatalog: required fields', () => {
  it.each(['id', 'grade', 'topic', 'titleKo', 'titleEn', 'icon', 'order', 'addedAt'])('pack meta needs %s', (key) => {
    const d = base();
    Reflect.deleteProperty(firstMeta(d), key);
    const errors = run(d);
    expect(errors).toContainEqual(expect.objectContaining({ file: 'catalog.json', rule: 'missing-field' }));
    expect(errors.filter((e) => e.rule === 'missing-field')).toHaveLength(1);
  });

  it.each(['id', 'word', 'meaningKo', 'pos', 'difficulty', 'pictureOk', 'dictationOk'])('word needs %s', (key) => {
    const d = base();
    Reflect.deleteProperty(d.packs['g1-farm']?.words[1] ?? {}, key);
    const errors = run(d);
    expect(errors.filter((e) => e.rule === 'missing-field')).toEqual([
      { file: 'packs/g1-farm.json', id: key === 'id' ? `words[1].${key}` : `pig.${key}`, rule: 'missing-field' },
    ]);
  });

  it.each(['schemaVersion', 'packId', 'words'])('pack file needs %s', (key) => {
    const d = base();
    Reflect.deleteProperty(d.packs['g1-farm'] ?? {}, key);
    expect(run(d)).toContainEqual({ file: 'packs/g1-farm.json', id: key, rule: 'missing-field' });
  });
});

describe('validateCatalog: grade and enums', () => {
  it.each([1, 2, 3, 4, 5, 6])('accepts grade %s with the matching prefix', (grade) => {
    const d = base();
    const id = `g${String(grade)}-solo`;
    const data = {
      catalog: { schemaVersion: 2, packs: [meta(id, grade)] },
      packs: { [id]: { schemaVersion: 1, packId: id, words: d.packs['g1-animals']?.words ?? [] } },
    };
    expect(run(data)).toEqual([]);
  });

  it.each([0, 7, 1.5, -1, '1', '1-2', '', null, NaN])('rejects grade %s', (grade) => {
    const d = base();
    firstMeta(d).grade = grade;
    expect(run(d)).toEqual([{ file: 'catalog.json', id: 'g1-animals.grade', rule: 'invalid-enum' }]);
  });

  it('rejects a pack id whose prefix disagrees with its grade', () => {
    const d = base();
    firstMeta(d).grade = 3;
    expect(run(d)).toEqual([{ file: 'catalog.json', id: 'g1-animals', rule: 'pack-id-grade-mismatch' }]);
  });

  it.each(['animals', 'g7-animals', 'g0-animals', 'g12-animals', 'b12-animals', 'g1-', 'g1-Animals', 'g1_animals', 'g1--x', 'g1-x-', ' g1-x'])(
    'rejects pack id format %s',
    (id) => {
      const d = base();
      firstMeta(d).id = id;
      expect(rules(d)).toContain('pack-id-format');
    },
  );

  it.each(['Noun', 'article', '', 1])('rejects pos %s', (pos) => {
    const d = base();
    firstWord(d).pos = pos;
    expect(run(d)).toEqual([{ file: 'packs/g1-animals.json', id: 'dog.pos', rule: 'invalid-enum' }]);
  });

  it.each([0, 4, 1.5, '1', -1])('rejects difficulty %s (only 1, 2, 3)', (difficulty) => {
    const d = base();
    firstWord(d).difficulty = difficulty;
    expect(rules(d)).toEqual(['invalid-enum']);
  });

  it.each([1, 2, 3])('accepts difficulty %s', (difficulty) => {
    const d = base();
    firstWord(d).difficulty = difficulty;
    expect(run(d)).toEqual([]);
  });

  it.each(['pictureOk', 'dictationOk'])('rejects non-boolean %s', (key) => {
    const d = base();
    firstWord(d)[key] = 'true';
    expect(rules(d)).toContain('invalid-type');
  });
});

describe('validateCatalog: pack meta values', () => {
  it.each([0, -1, 1.5, '1'])('rejects order %s (integer from 1)', (order) => {
    const d = base();
    firstMeta(d).order = order;
    expect(rules(d)).toEqual(['invalid-order']);
  });

  it('rejects two packs with the same order in one grade, allows it across grades', () => {
    const d = base();
    (d.catalog.packs[1] as Obj).order = 1;
    expect(run(d)).toEqual([{ file: 'catalog.json', id: 'g1-farm', rule: 'duplicate-order' }]);

    const ok = base();
    Object.assign(ok.catalog.packs[1] as Obj, { id: 'g3-farm', grade: 3, order: 1 });
    ok.packs['g3-farm'] = { ...(ok.packs['g1-farm'] as Obj & { words: Obj[] }), packId: 'g3-farm' };
    delete ok.packs['g1-farm'];
    expect(run(ok)).toEqual([]);
  });

  it.each(['2026-02-29', '2026-13-01', '2026-11-31', '2026/11/21', '26-11-21', '2026-11-21T00:00', ''])(
    'rejects addedAt %s',
    (addedAt) => {
      const d = base();
      firstMeta(d).addedAt = addedAt;
      expect(rules(d)).toEqual(['invalid-date']);
    },
  );

  it.each(['Animals', 'my animals', '', 'animals-'])('rejects topic slug %s', (topic) => {
    const d = base();
    firstMeta(d).topic = topic;
    expect(rules(d)).toEqual(['invalid-slug']);
  });

  it('rejects a malformed season', () => {
    const d = base();
    firstMeta(d).season = 'Winter 2026';
    expect(rules(d)).toEqual(['invalid-slug']);
  });

  it.each(['', ' 동물', '동물 '])('rejects title %j', (title) => {
    const d = base();
    firstMeta(d).titleKo = title;
    expect(rules(d)).toEqual(['invalid-text']);
  });

  it.each(['', 'dog', '🐶🐱', ':)', 'A'])('rejects pack icon %j', (icon) => {
    const d = base();
    firstMeta(d).icon = icon;
    expect(rules(d)).toEqual(['invalid-emoji']);
  });
});

describe('validateCatalog: catalog <-> packs', () => {
  it('reports a catalog pack with no file', () => {
    const d = base();
    delete d.packs['g1-farm'];
    expect(run(d)).toEqual([{ file: 'catalog.json', id: 'g1-farm', rule: 'pack-file-missing' }]);
  });

  it('reports an orphan pack file not in the catalog', () => {
    const d = base();
    d.packs['g1-extra'] = { schemaVersion: 1, packId: 'g1-extra', words: [word('ant', '🐜')] };
    expect(run(d)).toEqual([{ file: 'packs/g1-extra.json', id: 'g1-extra', rule: 'pack-file-orphan' }]);
  });

  it('reports a packId that differs from the file name', () => {
    const d = base();
    (d.packs['g1-farm'] as Obj).packId = 'g1-animals';
    expect(run(d)).toEqual([{ file: 'packs/g1-farm.json', id: 'packId', rule: 'pack-id-file-mismatch' }]);
  });

  it('reports a duplicate pack id in the catalog', () => {
    const d = base();
    Object.assign(d.catalog.packs[1] as Obj, { id: 'g1-animals' });
    expect(rules(d)).toContain('duplicate-pack-id');
  });

  it('reports an empty pack (0 words) but accepts a 1-word pack', () => {
    const d = base();
    (d.packs['g1-farm'] as Obj).words = [];
    expect(run(d)).toEqual([{ file: 'packs/g1-farm.json', id: 'g1-farm', rule: 'empty-pack' }]);
    d.packs['g1-farm']?.words.push(word('cow', '🐮'));
    expect(run(d)).toEqual([]);
  });

  it('accepts an empty catalog with no pack files', () => {
    expect(run({ catalog: { schemaVersion: 2, packs: [] }, packs: {} })).toEqual([]);
  });
});

describe('validateCatalog: word ids', () => {
  it('reports a duplicate word id inside one pack', () => {
    const d = base();
    d.packs['g1-animals']?.words.push(word('dog', '🐕', { meaningKo: '강아지' }));
    expect(run(d)).toEqual([{ file: 'packs/g1-animals.json', id: 'dog', rule: 'duplicate-word-id' }]);
  });

  it('reports a duplicate word id across packs (one word belongs to one pack)', () => {
    const d = base();
    d.packs['g1-farm']?.words.push(word('dog', '🐕', { meaningKo: '강아지' }));
    expect(run(d)).toEqual([{ file: 'packs/g1-farm.json', id: 'dog', rule: 'duplicate-word-id' }]);
  });

  it.each(['Dog', 'ice cream', 'ice_cream', '-dog', 'dog-', 'dog--x', '', 'café'])('rejects word id %j', (id) => {
    const d = base();
    firstWord(d).id = id;
    expect(rules(d)).toContain('word-id-format');
  });

  it('rejects reusing a retired id', () => {
    const d = base();
    expect(run({ ...d, retired: { ids: ['cat'] } })).toEqual([
      { file: 'packs/g1-animals.json', id: 'cat', rule: 'retired-id-reused' },
    ]);
  });

  it('rejects a malformed retired.json', () => {
    expect(rules({ ...base(), retired: { ids: 'cat' } })).toEqual(['invalid-shape']);
    expect(rules({ ...base(), retired: { ids: ['Cat', 3] } })).toEqual(['word-id-format', 'word-id-format']);
    expect(rules({ ...base(), retired: { ids: [], note: 'x' } })).toEqual(['unknown-key']);
    expect(rules({ ...base(), retired: { ids: [], packIds: 'b12-animals' } })).toEqual(['invalid-type']);
    expect(rules({ ...base(), retired: { ids: [], packIds: ['Old', 3] } })).toEqual(['pack-id-format', 'pack-id-format']);
  });

  it('rejects reusing a retired pack id (ADR 0012: the old b12-/b34-/b56- ids)', () => {
    const d = base();
    expect(run({ ...d, retired: { ids: [], packIds: ['g1-farm'] } })).toEqual([
      { file: 'catalog.json', id: 'g1-farm', rule: 'retired-pack-id-reused' },
    ]);
    expect(run({ ...d, retired: { ids: [], packIds: ['b12-farm', 'b34-food'] } })).toEqual([]);
  });

  it('requires the ids list in retired.json', () => {
    expect(rules({ ...base(), retired: { packIds: [] } })).toEqual(['invalid-shape']);
  });
});

describe('validateCatalog: spelling and meaning', () => {
  it.each(['dog ', ' dog', 'ice  cream', 'dog2', 'dog!', "'dog", 'ice-', '', 'café'])('rejects spelling %j', (w) => {
    const d = base();
    firstWord(d).word = w;
    expect(rules(d)).toEqual(['invalid-spelling']);
  });

  it.each(['dOg', 'DOG', 'ice Cream'])('rejects capitals after the first letter: %s', (w) => {
    const d = base();
    firstWord(d).word = w;
    expect(rules(d)).toEqual(['invalid-case']);
  });

  it('rejects the same (word, meaningKo) pair twice', () => {
    const d = base();
    d.packs['g1-farm']?.words.push(word('dog', '🐕', { id: 'dog-2', meaningKo: '뜻dog' }));
    expect(run(d)).toEqual([{ file: 'packs/g1-farm.json', id: 'dog-2', rule: 'duplicate-word-meaning' }]);
  });

  it(`accepts meanings of 1 and ${MEANING_MAX_LENGTH} characters, rejects 0 and ${MEANING_MAX_LENGTH + 1}`, () => {
    expect(isValidMeaning('개')).toBe(true);
    expect(isValidMeaning('가'.repeat(MEANING_MAX_LENGTH))).toBe(true);
    expect(isValidMeaning('')).toBe(false);
    expect(isValidMeaning('가'.repeat(MEANING_MAX_LENGTH + 1))).toBe(false);
    const d = base();
    firstWord(d).meaningKo = '가'.repeat(MEANING_MAX_LENGTH + 1);
    expect(run(d)).toEqual([{ file: 'packs/g1-animals.json', id: 'dog.meaningKo', rule: 'invalid-meaning' }]);
  });

  it.each([' 개', '개 ', 3, null])('rejects meaning %j', (m) => {
    const d = base();
    firstWord(d).meaningKo = m;
    expect(rules(d)).toEqual(['invalid-meaning']);
  });
});

describe('validateCatalog: emoji', () => {
  it('requires an emoji when pictureOk is true, not when false', () => {
    const d = base();
    delete firstWord(d).emoji;
    expect(run(d)).toEqual([{ file: 'packs/g1-animals.json', id: 'dog.emoji', rule: 'emoji-required' }]);
    firstWord(d).pictureOk = false;
    expect(run(d)).toEqual([]);
  });

  it.each(['', 'dog', '🐶🐱', '🐶 ', 'A', '1', '#'])('rejects emoji %j', (emoji) => {
    const d = base();
    firstWord(d).emoji = emoji;
    expect(rules(d)).toEqual(['invalid-emoji']);
  });

  it.each(['🏟️', '⛰️', '👨‍👩‍👧', '🇰🇷', '👍🏽'])('accepts multi-codepoint emoji %s as one', (emoji) => {
    expect(isSingleEmoji(emoji)).toBe(true);
  });

  it('rejects the same emoji twice among picture words in one pack, allows it across packs or for non-picture words', () => {
    const d = base();
    d.packs['g1-animals']?.words.push(word('puppy', '🐶'));
    expect(run(d)).toEqual([{ file: 'packs/g1-animals.json', id: 'puppy.emoji', rule: 'duplicate-emoji' }]);

    const ok = base();
    ok.packs['g1-animals']?.words.push(word('puppy', '🐶', { pictureOk: false }));
    ok.packs['g1-farm']?.words.push(word('hound', '🐶'));
    expect(run(ok)).toEqual([]);
  });
});

describe('validateCatalog: examples and distractors', () => {
  it('requires exampleEn and exampleKo together', () => {
    const d = base();
    firstWord(d).exampleEn = 'I have a dog.';
    expect(run(d)).toEqual([{ file: 'packs/g1-animals.json', id: 'dog', rule: 'example-pair' }]);
    delete firstWord(d).exampleEn;
    firstWord(d).exampleKo = '나는 개가 있어요.';
    expect(rules(d)).toEqual(['example-pair']);
  });

  it('rejects blank examples', () => {
    const d = base();
    Object.assign(firstWord(d), { exampleEn: '', exampleKo: ' 나는 개가 있어요.' });
    expect(rules(d)).toEqual(['invalid-text', 'invalid-text']);
  });

  it('rejects unknown, self and other-grade distractors', () => {
    const d = base();
    d.catalog.packs.push(meta('g3-food', 3));
    d.packs['g3-food'] = { schemaVersion: 1, packId: 'g3-food', words: [word('apple', '🍎')] };
    firstWord(d).distractors = ['wolf', 'dog', 'apple', 'cat', 'cow'];
    expect(run(d)).toEqual([
      { file: 'packs/g1-animals.json', id: 'dog', rule: 'distractor-unknown' },
      { file: 'packs/g1-animals.json', id: 'dog', rule: 'distractor-self' },
      { file: 'packs/g1-animals.json', id: 'dog', rule: 'distractor-grade' },
    ]);
  });

  it('rejects distractors that are not an array of strings', () => {
    const d = base();
    firstWord(d).distractors = 'cat';
    expect(rules(d)).toEqual(['invalid-type']);
    firstWord(d).distractors = [3];
    expect(rules(d)).toEqual(['invalid-type']);
  });
});

describe('helpers', () => {
  it('isIsoDate accepts real dates including leap days', () => {
    expect(isIsoDate('2028-02-29')).toBe(true);
    expect(isIsoDate('2026-12-31')).toBe(true);
    expect(isIsoDate('2026-02-29')).toBe(false);
    expect(isIsoDate(20261121)).toBe(false);
  });

  it('countPictureWords counts pictureOk words only (picture games need 4)', () => {
    const d = base();
    expect(countPictureWords(d.packs['g1-animals'])).toBe(4);
    firstWord(d).pictureOk = false;
    expect(countPictureWords(d.packs['g1-animals'])).toBe(3);
    expect(countPictureWords(null)).toBe(0);
    expect(countPictureWords({ words: 'x' })).toBe(0);
  });
});
