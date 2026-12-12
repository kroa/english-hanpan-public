import { describe, expect, it } from 'vitest';
import { TALK_MIN_UNIQUE_WORDS, lineHasWord, lineWordCount, validateTalk, type TalkWordRef } from './validateTalk';

const WORDS: TalkWordRef[] = [
  { id: 'dog', word: 'dog', grade: 1 },
  { id: 'cat', word: 'cat', grade: 1 },
  { id: 'bird', word: 'bird', grade: 1 },
  { id: 'apple', word: 'apple', grade: 3 },
  { id: 'milk', word: 'milk', grade: 3 },
  { id: 'ice-cream', word: 'ice cream', grade: 3 },
  { id: 'library', word: 'library', grade: 5 },
  { id: 'bank', word: 'bank', grade: 4 },
];

type Obj = Record<string, unknown>;
const clone = <T>(v: T): T => structuredClone(v);

const meta = (id: string, grade: number, order = 1): Obj => ({
  id,
  grade,
  topic: 'greetings',
  titleKo: '인사하기',
  titleEn: 'Hello',
  icon: '👋',
  order,
  addedAt: '2026-11-23',
});

/** A valid grade-3 scene: 3 single turns, 3 choices, 5 words, 3 practice lines (like sample 01). */
function g3Scene(): Obj {
  const turn = (n: number, next: string, words: string[]) => ({
    id: `t${n}`,
    kind: 'single',
    mongle: { en: `How are you ${n}?`, ko: '어때?' },
    answer: {
      id: `t${n}-a`,
      line: { en: `I'm good ${n}.`, ko: '좋아.' },
      reply: { en: `Great! I like ${words.join(' and ')}.`, ko: '좋아해.', wordIds: words },
      next,
    },
    wrong: [
      { id: `t${n}-w1`, line: { en: `Goodbye ${n}!`, ko: '잘 가!' } },
      { id: `t${n}-w2`, line: { en: `Yes, I do ${n}.`, ko: '응.' } },
    ],
  });
  return {
    schemaVersion: 1,
    sceneId: 'g3-hello',
    start: 't1',
    turns: [turn(1, 't2', ['dogs', 'cats']), turn(2, 't3', ['apples']), turn(3, 'end', ['milk', 'birds'])].map((t, i) => {
      const ids = [['dog', 'cat'], ['apple'], ['milk', 'bird']][i] ?? [];
      return { ...t, answer: { ...t.answer, reply: { ...t.answer.reply, wordIds: ids } } };
    }),
    practice: [
      { id: 'g3-hello-p1', turnId: 't1' },
      { id: 'g3-hello-p2', turnId: 't2' },
      { id: 'g3-hello-p3', turnId: 't3' },
    ],
  };
}

/** A valid grade-1 scene: 3 turns (정책 결정), 2 choices with emoji, 3 words. */
function g1Scene(): Obj {
  const turn = (n: number, next: string): Obj => ({
    id: `t${n}`,
    kind: 'single',
    mongle: { en: 'Is it a dog?', ko: '개야?', wordIds: ['dog'] },
    answer: {
      id: `t${n}-a`,
      line: { en: 'Yes, a dog!', ko: '응, 개야!', emoji: '🐶', wordIds: ['dog'] },
      reply: { en: 'I like birds.', ko: '새가 좋아.', wordIds: ['bird'] },
      next,
    },
    wrong: [{ id: `t${n}-w`, line: { en: 'A cat!', ko: '고양이!', emoji: '🐱', wordIds: ['cat'] } }],
  });
  return {
    schemaVersion: 1,
    sceneId: 'g1-pets',
    start: 't1',
    turns: [turn(1, 't2'), turn(2, 't3'), turn(3, 'end')],
    practice: [{ id: 'g1-pets-p1', turnId: 't1' }],
  };
}

const catalog = (...metas: Obj[]) => ({ schemaVersion: 1, scenes: metas });
const valid = () => ({ catalog: catalog(meta('g3-hello', 3)), scenes: { 'g3-hello': g3Scene() } as Obj });
const rules = (data: { catalog: unknown; scenes: Obj }) => validateTalk(data, WORDS).errors.map((e) => e.rule);

function withScene(edit: (s: Obj & { turns: Obj[]; practice: Obj[] }) => void, grade = 3) {
  const data = valid();
  const scene = clone(g3Scene()) as Obj & { turns: Obj[]; practice: Obj[] };
  edit(scene);
  data.scenes['g3-hello'] = scene;
  if (grade !== 3) data.catalog = catalog(meta('g3-hello', grade));
  return rules(data);
}

describe('validateTalk: valid data', () => {
  it('accepts a grade-3 scene and a grade-1 scene', () => {
    expect(validateTalk(valid(), WORDS).errors).toEqual([]);
    const data = { catalog: catalog(meta('g3-hello', 3), meta('g1-pets', 1)), scenes: { 'g3-hello': g3Scene(), 'g1-pets': g1Scene() } };
    const result = validateTalk(data, WORDS);
    expect(result.errors).toEqual([]);
    expect(result.uniqueWords).toBe(5);
  });

  it(`warns (not errors) under ${TALK_MIN_UNIQUE_WORDS} unique words until enforced`, () => {
    const result = validateTalk(valid(), WORDS);
    expect(result.uniqueWordsShort).toBe(true);
    expect(result.errors).toEqual([]);
    expect(validateTalk(valid(), WORDS, { enforceUniqueWords: true }).errors.map((e) => e.rule)).toEqual(['unique-words']);
  });
});

describe('validateTalk: catalog and files', () => {
  it.each([
    ['schema-version', () => ({ ...valid(), catalog: { schemaVersion: 2, scenes: [meta('g3-hello', 3)] } })],
    ['unknown-key', () => ({ ...valid(), catalog: { ...catalog(meta('g3-hello', 3)), extra: 1 } })],
    ['scene-id-format', () => ({ catalog: catalog(meta('G3-hello', 3)), scenes: { 'G3-hello': { ...g3Scene(), sceneId: 'G3-hello' } } })],
    ['scene-id-grade-mismatch', () => ({ ...valid(), catalog: catalog(meta('g3-hello', 4)) })],
    ['invalid-enum', () => ({ ...valid(), catalog: catalog(meta('g3-hello', 7)) })],
    ['duplicate-scene-id', () => ({ ...valid(), catalog: catalog(meta('g3-hello', 3), meta('g3-hello', 3, 2)) })],
    ['duplicate-order', () => ({ catalog: catalog(meta('g3-hello', 3), meta('g3-two', 3)), scenes: { 'g3-hello': g3Scene(), 'g3-two': { ...g3Scene(), sceneId: 'g3-two', practice: [{ id: 'g3-two-p', turnId: 't1' }] } } })],
    ['invalid-order', () => ({ ...valid(), catalog: catalog({ ...meta('g3-hello', 3), order: 0 }) })],
    ['invalid-date', () => ({ ...valid(), catalog: catalog({ ...meta('g3-hello', 3), addedAt: '2026-02-30' }) })],
    ['invalid-slug', () => ({ ...valid(), catalog: catalog({ ...meta('g3-hello', 3), topic: 'Greetings' }) })],
    ['invalid-title', () => ({ ...valid(), catalog: catalog({ ...meta('g3-hello', 3), titleEn: 'Hi {name}' }) })],
    ['invalid-emoji', () => ({ ...valid(), catalog: catalog({ ...meta('g3-hello', 3), icon: '👋👋' }) })],
    ['missing-field', () => ({ ...valid(), catalog: catalog({ ...meta('g3-hello', 3), titleKo: undefined }) })],
    ['scene-file-missing', () => ({ ...valid(), scenes: {} })],
    ['scene-file-orphan', () => ({ ...valid(), scenes: { 'g3-hello': g3Scene(), 'g3-extra': g3Scene() } })],
    ['scene-id-file-mismatch', () => ({ ...valid(), scenes: { 'g3-hello': { ...g3Scene(), sceneId: 'g3-other' } } })],
    ['invalid-shape', () => ({ ...valid(), catalog: [] })],
  ])('%s', (rule, make) => {
    expect(rules(make())).toContain(rule);
  });

  it('checks the scene schemaVersion', () => {
    expect(withScene((s) => (s.schemaVersion = 2))).toContain('schema-version');
  });
});

const turnAt = (s: { turns: Obj[] }, i: number) => s.turns[i] as Obj & { answer: Obj & { line: Obj; reply: Obj }; wrong: (Obj & { line: Obj })[]; mongle: Obj };

describe('validateTalk: text (no template syntax can get in)', () => {
  it.each([
    ['curly braces', 'Hi {nickname}!'],
    ['dollar', 'Hi $name!'],
    ['percent', 'Hi %s!'],
    ['colon', 'Mongle: hi'],
    ['smart quote', 'I’m good.'],
    ['leading space', ' Hi!'],
    ['korean', '안녕 Mongle'],
  ])('rejects %s in en', (_label, en) => {
    expect(withScene((s) => (turnAt(s, 0).mongle.en = en))).toContain('invalid-en');
  });

  it('allows up to 60 characters and rejects 61', () => {
    const sixty = 'Hi friend '.repeat(6).trim() + 'x'.repeat(1); // 59 + 1 = 60
    expect(sixty.length).toBe(60);
    expect(withScene((s) => (turnAt(s, 0).mongle.en = 'a '.repeat(4) + 'b'.repeat(52)))).not.toContain('en-too-long');
    expect(withScene((s) => (turnAt(s, 0).mongle.en = 'a '.repeat(4) + 'b'.repeat(53)))).toContain('en-too-long');
  });

  it('limits words per line by grade (3학년 10 ok, 11 not; 1학년 6 ok, 7 not)', () => {
    expect(withScene((s) => (turnAt(s, 0).mongle.en = 'a b c d e f g h i j'))).not.toContain('too-many-words');
    expect(withScene((s) => (turnAt(s, 0).mongle.en = 'a b c d e f g h i j k'))).toContain('too-many-words');
    const g1 = (en: string) => {
      const scene = clone(g1Scene()) as Obj & { turns: Obj[] };
      turnAt(scene, 0).mongle.en = en;
      return rules({ catalog: catalog(meta('g1-pets', 1)), scenes: { 'g1-pets': scene } });
    };
    expect(g1('a b c d e f')).not.toContain('too-many-words');
    expect(g1('a b c d e f g')).toContain('too-many-words');
  });

  it('checks ko length 1..40 and emoji', () => {
    expect(withScene((s) => (turnAt(s, 0).mongle.ko = ''))).toContain('invalid-ko');
    expect(withScene((s) => (turnAt(s, 0).mongle.ko = '가'.repeat(40)))).not.toContain('invalid-ko');
    expect(withScene((s) => (turnAt(s, 0).mongle.ko = '가'.repeat(41)))).toContain('invalid-ko');
    expect(withScene((s) => (turnAt(s, 0).mongle.emoji = 'x'))).toContain('invalid-emoji');
  });

  it('requires an emoji on 1~2학년 choices', () => {
    const scene = clone(g1Scene()) as Obj & { turns: Obj[] };
    delete turnAt(scene, 0).answer.line.emoji;
    expect(rules({ catalog: catalog(meta('g1-pets', 1)), scenes: { 'g1-pets': scene } })).toContain('emoji-required');
  });

  it('rejects unknown keys in a line (e.g. a template field)', () => {
    expect(withScene((s) => (turnAt(s, 0).mongle.template = '{name}'))).toContain('unknown-key');
  });
});

describe('validateTalk: turn graph', () => {
  it('start and next must exist', () => {
    expect(withScene((s) => (s.start = 'zz'))).toContain('start-missing');
    expect(withScene((s) => (turnAt(s, 0).answer.next = 'zz'))).toContain('next-missing');
  });
  it('no cycles', () => {
    expect(withScene((s) => (turnAt(s, 2).answer.next = 't1'))).toContain('cycle');
  });
  it('every turn reachable from start', () => {
    expect(withScene((s) => (turnAt(s, 1).answer.next = 'end'))).toContain('unreachable-turn');
  });
  it('turn and choice ids are unique', () => {
    expect(withScene((s) => (turnAt(s, 1).id = 't1'))).toContain('duplicate-turn-id');
    expect(withScene((s) => (turnAt(s, 1).wrong[0] = { id: 't1-w1', line: { en: 'Another line.', ko: '다른 말.' } }))).toContain('duplicate-choice-id');
  });
  it('kind must be single or open', () => {
    expect(withScene((s) => (turnAt(s, 0).kind = 'quiz'))).toContain('invalid-enum');
  });
});

describe('validateTalk: turn shape and path length by grade', () => {
  it('3학년: 2~3 choices (1 or 2 wrong), not 4', () => {
    expect(withScene((s) => turnAt(s, 0).wrong.pop())).not.toContain('wrong-count');
    expect(withScene((s) => turnAt(s, 0).wrong.push({ id: 'x', line: { en: 'Nope.', ko: '아냐.' } }))).toContain('wrong-count');
    expect(withScene((s) => (turnAt(s, 0).wrong = []))).toContain('wrong-count');
  });
  it('1학년: exactly 2 choices', () => {
    const scene = clone(g1Scene()) as Obj & { turns: Obj[] };
    turnAt(scene, 0).wrong.push({ id: 'x', line: { en: 'Nope.', ko: '아냐.', emoji: '🙅' } });
    expect(rules({ catalog: catalog(meta('g1-pets', 1)), scenes: { 'g1-pets': scene } })).toContain('wrong-count');
  });
  it('rejects the same choice text twice in a turn', () => {
    expect(withScene((s) => (turnAt(s, 0).wrong[0] = { id: 't1-w1', line: { en: "i'm good 1.", ko: '좋아.' } }))).toContain('duplicate-choice-text');
  });
  it('3학년 paths: 3 turns ok, 4 not, 1 not', () => {
    expect(withScene((s) => {
      turnAt(s, 2).answer.next = 't4';
      s.turns.push({ ...clone(turnAt(s, 2)), id: 't4', answer: { ...clone(turnAt(s, 2).answer), id: 't4-a', next: 'end' }, wrong: [{ id: 't4-w', line: { en: 'No.', ko: '아니.' } }] });
    })).toContain('path-length');
    const one = withScene((s) => {
      s.turns = [{ ...turnAt(s, 0), answer: { ...turnAt(s, 0).answer, next: 'end' } }];
      s.practice = [{ id: 'g3-hello-p1', turnId: 't1' }];
    });
    expect(one).toContain('path-length');
  });
  it('1학년 paths: exactly 3 turns (정책 결정) — 1 not, 4 not', () => {
    const g1 = (edit: (s: Obj & { turns: Obj[] }) => void) => {
      const scene = clone(g1Scene()) as Obj & { turns: Obj[] };
      edit(scene);
      return rules({ catalog: catalog(meta('g1-pets', 1)), scenes: { 'g1-pets': scene } });
    };
    expect(g1(() => undefined)).not.toContain('path-length');
    expect(g1((s) => {
      s.turns = [{ ...turnAt(s, 0), answer: { ...turnAt(s, 0).answer, next: 'end' } }];
    })).toContain('path-length');
    expect(g1((s) => {
      turnAt(s, 2).answer.next = 't4';
      s.turns.push({ ...clone(turnAt(s, 2)), id: 't4', answer: { ...clone(turnAt(s, 2).answer), id: 't4-a', next: 'end' }, wrong: [{ id: 't4-w', line: { en: 'A cat!', ko: '고양이!', emoji: '🐱', wordIds: ['cat'] } }] });
    })).toContain('path-length');
  });
  it('open turns: choice count in range, branches limited (0 for 3학년)', () => {
    const branched = withScene((s) => {
      s.turns[0] = {
        id: 't1',
        kind: 'open',
        mongle: { en: 'Pick one.', ko: '골라.' },
        choices: [
          { id: 'c1', line: { en: 'A.', ko: '가' }, reply: { en: 'I like dogs and cats.', ko: '좋아.', wordIds: ['dog', 'cat'] }, next: 't2' },
          { id: 'c2', line: { en: 'B.', ko: '나' }, reply: { en: 'I like dogs and cats.', ko: '좋아.', wordIds: ['dog', 'cat'] }, next: 't3' },
        ],
      };
    });
    expect(branched).toContain('too-many-branches');
    const lonely = withScene((s) => {
      s.turns[0] = { id: 't1', kind: 'open', mongle: { en: 'Pick.', ko: '골라.' }, choices: [{ id: 'c1', line: { en: 'A.', ko: '가' }, reply: { en: 'Ok.', ko: '응' }, next: 't2' }] };
    });
    expect(lonely).toContain('choice-count');
  });
});

describe('validateTalk: words', () => {
  it('word ids must exist, appear in the line and fit the scene grade (word grade <= scene grade)', () => {
    expect(withScene((s) => (turnAt(s, 0).mongle.wordIds = ['zebra']))).toContain('word-unknown');
    expect(withScene((s) => (turnAt(s, 0).mongle.wordIds = ['milk']))).toContain('word-not-in-line');
    expect(withScene((s) => (turnAt(s, 0).mongle = { en: 'Go to the library.', ko: '도서관', wordIds: ['library'] }))).toContain('word-grade');
    // one grade above is also too hard for a grade 3 scene; the same grade is fine.
    expect(withScene((s) => (turnAt(s, 0).mongle = { en: 'Go to the bank.', ko: '은행', wordIds: ['bank'] }))).toContain('word-grade');
    expect(withScene((s) => (turnAt(s, 0).mongle = { en: 'I like milk.', ko: '우유', wordIds: ['milk'] }))).not.toContain('word-grade');
  });
  it('3학년 needs 4 words on every path (4 ok, 3 not)', () => {
    const four = withScene((s) => (turnAt(s, 2).answer.reply = { en: 'I like milk.', ko: '좋아.', wordIds: ['milk'] }));
    expect(four).not.toContain('too-few-path-words');
    const three = withScene((s) => {
      turnAt(s, 2).answer.reply = { en: 'Bye.', ko: '안녕.' };
    });
    expect(three).toContain('too-few-path-words');
  });
  it('only the shown reply of an open turn counts on that path', () => {
    const result = withScene((s) => {
      // the c2 path never shows the dog/cat reply of c1
      s.turns[0] = {
        id: 't1',
        kind: 'open',
        mongle: { en: 'Pick.', ko: '골라.' },
        choices: [
          { id: 'c1', line: { en: 'A.', ko: '가' }, reply: { en: 'I like dogs and cats.', ko: '좋아.', wordIds: ['dog', 'cat'] }, next: 't2' },
          { id: 'c2', line: { en: 'B.', ko: '나' }, reply: { en: 'Ok.', ko: '응' }, next: 't2' },
        ],
      };
    });
    expect(result).toContain('too-few-path-words');
  });
});

describe('validateTalk: practice', () => {
  it('1~3 lines', () => {
    expect(withScene((s) => (s.practice = []))).toContain('practice-count');
    expect(withScene((s) => s.practice.push({ id: 'g3-hello-p4', turnId: 't1' }))).toContain('practice-count');
    expect(withScene((s) => s.practice.splice(1))).not.toContain('practice-count');
  });
  it('no duplicate ids or turns, and the turn must be on every path', () => {
    expect(withScene((s) => (s.practice[1] = { id: 'g3-hello-p1', turnId: 't2' }))).toContain('duplicate-practice');
    expect(withScene((s) => (s.practice[1] = { id: 'g3-hello-p2', turnId: 't1' }))).toContain('duplicate-practice');
    expect(withScene((s) => (s.practice[0] = { id: 'g3-hello-p1', turnId: 'zz' }))).toContain('practice-turn');
  });
});

describe('line helpers', () => {
  it('counts words on spaces', () => {
    expect(lineWordCount("Hi! I'm Mongle. Nice to meet you!")).toBe(7);
    expect(lineWordCount('Bye-bye!')).toBe(1);
  });
  it('finds a spelling with word boundaries and s/es/ed/ing endings, any case', () => {
    expect(lineHasWord('Great! I like apples and milk.', 'apple')).toBe(true);
    expect(lineHasWord('Dogs run.', 'dog')).toBe(true);
    expect(lineHasWord('I like ice cream.', 'ice cream')).toBe(true);
    expect(lineHasWord('A hotdog.', 'dog')).toBe(false);
    expect(lineHasWord('Catalog.', 'cat')).toBe(false);
    expect(lineHasWord('I am a doggy.', 'dog')).toBe(false);
  });
});
