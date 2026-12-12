import { describe, expect, it } from 'vitest';
import { GRADES, type Grade } from '../lib/grade';
import { isSentenceId, lookupForm, sentenceText } from './dictationSchema';
import { validateDictation, type DictationDataSet, type DictationRefs, type DictationWordRef } from './validateDictation';

type Obj = Record<string, unknown>;
const ALPHA = 'abcdefghijklmnopqrstuvwxyz';
/** A made-up noun, unique per grade and number: 3 letters in grade 1, 4 letters elsewhere. */
const noun = (grade: Grade, i: number) => (grade === 1 ? `b${ALPHA[Math.floor(i / 26) % 26] ?? 'a'}${ALPHA[i % 26] ?? 'a'}` : `${'cdfgh'[grade - 2] ?? 'c'}o${ALPHA[Math.floor(i / 26) % 26] ?? 'a'}${ALPHA[i % 26] ?? 'a'}`);

function sentence(grade: Grade, i: number): Obj {
  const n = noun(grade, i);
  const words: Record<Grade, string[]> = {
    1: ['The', n],
    2: ['I', 'like', n],
    3: ['I', 'like', n],
    4: ['I', 'like', 'the', n],
    5: ['I', 'like', 'the', n],
    6: ['Yes,', 'I', 'like', 'the', n],
  };
  const s: Obj = {
    id: `s${String(grade)}-${String(i + 1).padStart(3, '0')}`,
    words: words[grade],
    end: '.',
    ko: '좋아해요.',
    emoji: '🐶',
    packId: `g${String(grade)}-pack`,
    wordIds: [n],
    source: 'original',
    addedAt: '2026-12-06',
  };
  if (grade <= 4) s.spell = { index: grade === 1 ? 1 : grade <= 3 ? 2 : 3 };
  return s;
}

function dataSet(): { data: DictationDataSet; refs: DictationRefs } {
  const files: Record<string, Obj> = {};
  const words: DictationWordRef[] = [];
  for (const grade of GRADES) {
    files[`sentences-g${String(grade)}`] = { schemaVersion: 1, grade, sentences: Array.from({ length: 24 }, (_, i) => sentence(grade, i)) };
    for (let i = 0; i < 24; i += 1) words.push({ id: noun(grade, i), word: noun(grade, i), packId: `g${String(grade)}-pack`, dictationOk: true });
  }
  words.push({ id: 'red', word: 'red', packId: 'g1-pack', dictationOk: false }, { id: 'other', word: 'other', packId: 'g3-other', dictationOk: true });
  return {
    data: { files, lexicon: { schemaVersion: 1, functionWords: ['the', 'I', 'like', 'yes', "i'm", "it's"], blocked: ['two', 'no'] } },
    refs: {
      words,
      packs: new Map<string, Grade>([...GRADES.map((g) => [`g${String(g)}-pack`, g] as const), ['g3-other', 3]]),
      retiredIds: ['tornado'],
      talkTurns: new Map([['g1-farm', new Set(['t1', 't2'])]]),
      freePackIds: { 1: ['g1-pack'], 2: ['g2-pack'], 3: ['g3-pack'], 4: ['g4-pack'], 5: ['g5-pack'], 6: ['g6-pack'] },
    },
  };
}

const sentencesOf = (data: DictationDataSet, grade: Grade) => (data.files[`sentences-g${String(grade)}`] as { sentences: Obj[] }).sentences;
const first = (data: DictationDataSet, grade: Grade): Obj => {
  const s = sentencesOf(data, grade)[0];
  if (!s) throw new Error('no sentence');
  return s;
};
const rules = (data: DictationDataSet, refs: DictationRefs) => validateDictation(data, refs).errors.map((e) => `${e.id ?? '-'}:${e.rule}${e.detail ? `:${e.detail}` : ''}`);

describe('validateDictation', () => {
  it('a valid set passes and counts each grade', () => {
    const { data, refs } = dataSet();
    const result = validateDictation(data, refs);
    expect(result.errors).toEqual([]);
    expect(result.counts).toEqual({ 1: 24, 2: 24, 3: 24, 4: 24, 5: 24, 6: 24 });
  });

  it('schema version, missing file, file grade, unknown keys and fields', () => {
    const { data, refs } = dataSet();
    const files = data.files as Record<string, Obj>;
    (files['sentences-g2'] as Obj).schemaVersion = 2;
    (files['sentences-g3'] as Obj).grade = 4;
    delete files['sentences-g4'];
    first(data, 5).extra = 1;
    delete first(data, 5).emoji;
    const r = rules(data, refs);
    expect(r).toContain('-:schema-version');
    expect(r).toContain('-:file-grade-mismatch');
    expect(r).toContain('-:file-missing');
    expect(r).toContain('s5-001:unknown-key:extra');
    expect(r).toContain('s5-001:missing-field:emoji');
    expect(r).toContain('s5-001:invalid-emoji');
  });

  it('ids: format, the file grade, unique across files (D11)', () => {
    const { data, refs } = dataSet();
    first(data, 1).id = 's1-01';
    first(data, 2).id = 's3-002';
    (sentencesOf(data, 2)[1] as Obj).id = 's2-005';
    const r = rules(data, refs);
    expect(r).toContain('s1-01:id-format');
    expect(r).toContain('s3-002:id-grade-mismatch');
    expect(r).toContain('s3-002:duplicate-id');
    expect(r).toContain('s2-005:duplicate-id');
  });

  it.each([
    [1, 2, 3],
    [2, 3, 4],
    [3, 3, 4],
    [4, 4, 5],
    [5, 4, 6],
    [6, 5, 7],
  ] as const)('grade %i: %i..%i words; one fewer or one more is an error', (grade, min, max) => {
    const fill = (n: number) => (n < 2 ? ['The'] : ['The', ...Array.from({ length: n - 2 }, () => 'like'), noun(grade, 0)]);
    const ok = dataSet();
    first(ok.data, grade).words = fill(min);
    sentencesOf(ok.data, grade)[1] = { ...sentence(grade, 1), words: fill(max) };
    if (grade <= 4) {
      first(ok.data, grade).spell = { index: min - 1 };
      (sentencesOf(ok.data, grade)[1] as Obj).spell = { index: max - 1 };
      (sentencesOf(ok.data, grade)[1] as Obj).words = ['The', ...Array.from({ length: max - 2 }, () => 'like'), noun(grade, 1)];
    }
    expect(rules(ok.data, ok.refs).filter((e) => e.includes('word-count'))).toEqual([]);

    const bad = dataSet();
    first(bad.data, grade).words = fill(min - 1);
    (sentencesOf(bad.data, grade)[1] as Obj).words = fill(max + 1);
    const r = rules(bad.data, bad.refs).filter((e) => e.includes('word-count'));
    expect(r).toHaveLength(2);
  });

  it('cards: letters with one contraction part; contractions not in grade 5; capitals for the first word and I', () => {
    const { data, refs } = dataSet();
    first(data, 2).words = ["I'm", 'like', 'the', noun(2, 0)];
    first(data, 5).words = ["It's", 'like', 'the', noun(5, 0)];
    first(data, 3).words = ['i', 'like', 'the', noun(3, 0)];
    first(data, 4).words = ['the', 'like', 'the', noun(4, 0)];
    (sentencesOf(data, 4)[1] as Obj).words = ['The', 'li-ke', 'the', noun(4, 1)];
    const r = rules(data, refs);
    expect(r.filter((e) => e.startsWith('s2-001'))).toEqual([]);
    expect(r).toContain("s5-001:contraction:It's");
    expect(r).toContain('s3-001:capital:i');
    expect(r).toContain('s4-001:capital:the');
    expect(r).toContain('s4-002:word-format:li-ke');
  });

  it('commas: grade 6 only, at most one, never on the last word', () => {
    const { data, refs } = dataSet();
    first(data, 5).words = ['Yes,', 'like', 'the', noun(5, 0)];
    first(data, 6).words = ['Yes,', 'I,', 'like', 'the', noun(6, 0)];
    (sentencesOf(data, 6)[1] as Obj).words = ['Yes', 'I', 'like', 'the', `${noun(6, 1)},`];
    const r = rules(data, refs);
    expect(r).toContain('s5-001:comma:Yes,');
    expect(r).toContain('s6-001:comma:2 commas');
    expect(r).toContain(`s6-002:comma:${noun(6, 1)},`);
  });

  it('end mark, Korean meaning, date', () => {
    const { data, refs } = dataSet();
    first(data, 1).end = ',';
    first(data, 2).ko = ' ';
    first(data, 3).ko = '가'.repeat(41); // also over the grade limit: ko-length
    first(data, 4).addedAt = '2026-02-30';
    const r = rules(data, refs);
    expect(r).toContain('s1-001:invalid-end');
    expect(r).toContain('s2-001:invalid-ko');
    expect(r).toContain('s3-001:ko-length:41/20');
    expect(r).toContain('s4-001:invalid-date:addedAt');
  });

  it('spelling step: required in grades 1~4, absent in 5~6, lowercase a-z, length by grade', () => {
    const { data, refs } = dataSet();
    delete first(data, 1).spell;
    first(data, 5).spell = { index: 3 };
    first(data, 2).spell = { index: 9 };
    first(data, 3).spell = { index: 0 }; // "I": capital
    (sentencesOf(data, 1)[1] as Obj).words = ['The', 'bird'];
    (sentencesOf(data, 1)[1] as Obj).wordIds = undefined;
    delete (sentencesOf(data, 1)[1] as Obj).wordIds;
    (sentencesOf(data, 4)[1] as Obj).words = ['I', 'like', 'the', 'cat'];
    const words = [...refs.words, { id: 'bird', word: 'bird', packId: 'g1-pack', dictationOk: true }, { id: 'cat', word: 'cat', packId: 'g1-pack', dictationOk: true }];
    const r = rules(data, { ...refs, words });
    expect(r).toContain('s1-001:spell-required');
    expect(r).toContain('s5-001:spell-forbidden');
    expect(r).toContain('s2-001:spell-index');
    expect(r).toContain('s3-001:spell-word:I');
    expect(r).toContain('s1-002:spell-length:bird'); // grade 1: exactly 3
    expect(r).toContain('s4-002:spell-length:cat'); // grade 4: 4~7
  });

  it('sound filter: blocked words, dictationOk false, unknown words; the function-word list allows the rest (case and comma ignored)', () => {
    const { data, refs } = dataSet();
    first(data, 1).words = ['Two', noun(1, 0)];
    first(data, 2).words = ['I', 'like', 'red', noun(2, 0)];
    first(data, 3).words = ['I', 'like', 'zebras', noun(3, 0)];
    first(data, 6).words = ['YES,', 'I', 'like', 'the', noun(6, 0)];
    const r = rules(data, refs);
    expect(r).toContain('s1-001:word-blocked:Two');
    expect(r).toContain('s2-001:word-not-dictation-ok:red');
    expect(r).toContain('s3-001:word-unknown:zebras');
    expect(r.filter((e) => e.startsWith('s6-001'))).toEqual([]);
  });

  it('a word that is dictationOk false in any pack is refused', () => {
    const { data, refs } = dataSet();
    const words = [...refs.words, { id: `${noun(3, 0)}-2`, word: noun(3, 0), packId: 'g3-other', dictationOk: false }];
    expect(rules(data, { ...refs, words })).toContain(`s3-001:word-not-dictation-ok:${noun(3, 0)}`);
  });

  it('links: packId and wordIds must exist; retired ids and repeats are refused', () => {
    const { data, refs } = dataSet();
    first(data, 1).packId = 'g1-nope';
    first(data, 2).wordIds = ['tornado'];
    first(data, 3).wordIds = ['ghost'];
    first(data, 4).wordIds = [noun(4, 0), noun(4, 0)];
    first(data, 5).wordIds = [];
    const r = rules(data, refs);
    expect(r).toContain('s1-001:pack-unknown:g1-nope');
    expect(r).toContain('s2-001:word-id-retired:tornado');
    expect(r).toContain('s3-001:word-id-unknown:ghost');
    expect(r).toContain('s4-001:word-id-duplicate');
    expect(r).toContain('s5-001:invalid-type:wordIds');
  });

  it('source: original or an existing talk turn; talk lines at most 30% of a file (7/24 ok, 8/24 not)', () => {
    const ok = dataSet();
    for (let i = 0; i < 7; i += 1) (sentencesOf(ok.data, 1)[i] as Obj).source = 'talk:g1-farm#t1';
    expect(rules(ok.data, ok.refs)).toEqual([]);
    const bad = dataSet();
    for (let i = 0; i < 8; i += 1) (sentencesOf(bad.data, 1)[i] as Obj).source = 'talk:g1-farm#t2';
    first(bad.data, 2).source = 'talk:g1-farm#t9';
    (sentencesOf(bad.data, 2)[1] as Obj).source = 'book';
    const r = rules(bad.data, bad.refs);
    expect(r).toContain('-:talk-ratio:8/24');
    expect(r).toContain('s2-001:talk-unknown:talk:g1-farm#t9');
    expect(r).toContain('s2-002:invalid-source:book');
  });

  it('the same sentence twice (case ignored) is an error, across files too', () => {
    const { data, refs } = dataSet();
    first(data, 3).words = ['I', 'like', noun(2, 0)];
    first(data, 3).wordIds = [noun(2, 0)];
    (sentencesOf(data, 4)[1] as Obj).words = ['I', 'LIKE', 'the', noun(4, 0)];
    (sentencesOf(data, 4)[1] as Obj).wordIds = [noun(4, 0)];
    const r = rules(data, refs);
    expect(r).toContain('s3-001:duplicate-text:s2-001');
    expect(r).toContain('s4-002:duplicate-text:s4-001');
  });

  it('at least 24 sentences per grade; a disabled sentence does not count (boundary 24/23)', () => {
    const { data, refs } = dataSet();
    first(data, 2).disabled = true;
    first(data, 2).disabledReason = '기기 음성이 이상함';
    sentencesOf(data, 3).pop();
    first(data, 4).disabled = false;
    first(data, 5).disabledReason = '';
    const r = rules(data, refs);
    expect(r).toContain('-:too-few-sentences:23/24');
    expect(r.filter((e) => e.includes('too-few'))).toHaveLength(2);
    expect(r).toContain('s4-001:invalid-type:disabled');
    expect(r).toContain('s5-001:invalid-type:disabledReason');
  });

  it('free pack: round + 2 linked sentences (grade 1 needs 7: 7 ok, 6 not; grade 3 needs 8: 8 ok, 7 not)', () => {
    const unlink = (data: DictationDataSet, grade: Grade, keep: number) => {
      for (const [i, s] of sentencesOf(data, grade).entries()) {
        if (i < keep) continue;
        s.packId = 'g3-other';
        s.wordIds = ['other'];
      }
    };
    const ok = dataSet();
    unlink(ok.data, 1, 7);
    unlink(ok.data, 3, 8);
    expect(rules(ok.data, ok.refs)).toEqual([]);
    const bad = dataSet();
    unlink(bad.data, 1, 6);
    unlink(bad.data, 3, 7);
    const r = rules(bad.data, bad.refs);
    expect(r).toContain('-:free-pack-short:6/7');
    expect(r).toContain('-:free-pack-short:7/8');
  });

  it('a sentence linked by wordIds only (no packId) counts for the free pack', () => {
    const { data, refs } = dataSet();
    for (const s of sentencesOf(data, 1)) delete s.packId;
    expect(rules(data, refs)).toEqual([]);
  });

  it('lexicon: shape, duplicates, and a word in both lists', () => {
    const { data, refs } = dataSet();
    const r = rules({ ...data, lexicon: { schemaVersion: 1, functionWords: ['the', 'I', 'like', 'yes', 'the', 'to'], blocked: ['To', 'two words'] } }, refs);
    expect(r).toContain('-:lexicon-duplicate:functionWords:the');
    expect(r).toContain('-:lexicon-conflict:to');
    expect(r).toContain('-:lexicon-shape:blocked:two words');
    expect(rules({ ...data, lexicon: [] }, refs)).toContain('-:invalid-shape');
  });

  it('never throws on damaged files', () => {
    const { refs } = dataSet();
    const files = { 'sentences-g1': null, 'sentences-g2': { sentences: 'x' }, 'sentences-g3': { schemaVersion: 1, grade: 3, sentences: [null, 5, { id: 7, words: 'x', spell: 'x' }] } };
    expect(() => validateDictation({ files, lexicon: null }, refs)).not.toThrow();
  });
});

describe('validateDictation difficulty limits (ADR 0018 revision 1)', () => {
  const only = (data: DictationDataSet, refs: DictationRefs, rule: string) => rules(data, refs).filter((e) => e.includes(`:${rule}`));
  it.each([
    [1, 3],
    [2, 4],
    [3, 4],
    [4, 5],
    [5, 6],
    [6, 7],
  ] as const)('grade %i: exactly the cap is ok, cap + 1 is word-count', (grade, cap) => {
    const make = (n: number) => {
      const d = dataSet();
      (sentencesOf(d.data, grade)[0] as Obj).words = ['I', ...Array.from({ length: n - 2 }, () => 'like'), noun(grade, 0)];
      if (grade <= 4) (sentencesOf(d.data, grade)[0] as Obj).spell = { index: n - 1 };
      return d;
    };
    const ok = make(cap);
    expect(only(ok.data, ok.refs, 'word-count')).toEqual([]);
    const bad = make(cap + 1);
    expect(only(bad.data, bad.refs, 'word-count')).toEqual([`s${String(grade)}-001:word-count:${String(cap + 1)}`]);
  });

  it('grade 1: 2-word sentences 12 ok, 11 not; grade 2: 3-word sentences 16 ok, 15 not', () => {
    const g1 = (twoWord: number) => {
      const d = dataSet();
      sentencesOf(d.data, 1).forEach((s, i) => {
        if (i >= twoWord) {
          s.words = ['I', 'like', noun(1, i)];
          s.spell = { index: 2 };
        }
      });
      return d;
    };
    expect(only(g1(12).data, g1(12).refs, 'short-sentences')).toEqual([]);
    const bad1 = g1(11);
    expect(only(bad1.data, bad1.refs, 'short-sentences')).toEqual(['-:short-sentences:2words 11/12']);
    const g2 = (threeWord: number) => {
      const d = dataSet();
      sentencesOf(d.data, 2).forEach((s, i) => {
        if (i >= threeWord) {
          s.words = ['I', 'like', 'the', noun(2, i)];
          s.spell = { index: 3 };
        }
      });
      return d;
    };
    expect(only(g2(16).data, g2(16).refs, 'short-sentences')).toEqual([]);
    const bad2 = g2(15);
    expect(only(bad2.data, bad2.refs, 'short-sentences')).toEqual(['-:short-sentences:3words 15/16']);
  });

  it('average cap: grade 4 at 4.9 passes (22 four-word + 2 ... 5-word), above 4.9 fails', () => {
    // 24 sentences: k with 5 words, the rest 4 words. mean = 4 + k/24; 4.9 -> k = 21.6, so k=21 ok, k=22 not.
    const make = (k: number) => {
      const d = dataSet();
      sentencesOf(d.data, 4).forEach((s, i) => {
        if (i < k) s.words = ['I', 'like', 'the', 'the', noun(4, i)];
      });
      return d;
    };
    expect(only(make(21).data, make(21).refs, 'avg-words')).toEqual([]);
    const bad = make(22);
    expect(only(bad.data, bad.refs, 'avg-words')).toEqual(['-:avg-words:4.92/4.9']);
  });

  it('ko length: 14 ok / 15 not in grades 1~2, 20 / 21 in grade 3 (spaces count)', () => {
    const { data, refs } = dataSet();
    first(data, 1).ko = '가'.repeat(14);
    first(data, 2).ko = '가'.repeat(15);
    first(data, 3).ko = `${'가'.repeat(10)} ${'나'.repeat(10)}`; // 21 with the space
    (sentencesOf(data, 3)[1] as Obj).ko = `${'가'.repeat(10)} ${'나'.repeat(9)}`; // 20
    const r = only(data, refs, 'ko-length');
    expect(r).toEqual(['s2-001:ko-length:15/14', 's3-001:ko-length:21/20']);
  });

  it('ko must not hold letters or digits', () => {
    const { data, refs } = dataSet();
    first(data, 1).ko = '개 dog';
    first(data, 2).ko = '3마리';
    first(data, 3).ko = '좋아요.';
    expect(only(data, refs, 'ko-latin')).toEqual(['s1-001:ko-latin', 's2-001:ko-latin']);
  });

  it('letter count: grade 1 at 12 ok, 13 not', () => {
    const { data, refs } = dataSet();
    first(data, 1).words = ['Abcdefg', 'hijkl'];
    (sentencesOf(data, 1)[1] as Obj).words = ['Abcdefg', 'hijklm'];
    expect(only(data, refs, 'letter-count')).toEqual(['s1-002:letter-count:13/12']);
  });

  it('a disabled sentence is left out of the difficulty, talk, duplicate and count rules but needs disabledReason', () => {
    const { data, refs } = dataSet();
    const g1 = first(data, 1);
    g1.words = ['A', 'b', 'c', 'd', 'e', 'f'];
    g1.ko = 'dog 15자가넘는아주긴한글뜻입니다';
    g1.source = 'talk:g1-farm#t1';
    g1.disabled = true;
    g1.disabledReason = 'shortened:2026-12-09';
    const old = first(data, 2);
    const dup = { ...sentencesOf(data, 2)[1] };
    sentencesOf(data, 2)[0] = { ...old, id: 's2-001', disabled: true };
    sentencesOf(data, 2)[1] = dup;
    const r = rules(data, refs);
    const noRule = ['word-count', 'ko-length', 'ko-latin', 'letter-count', 'talk-ratio', 'duplicate-text', 'short-sentences', 'avg-words'];
    expect(r.filter((e) => e.startsWith('s1-001:') && noRule.some((x) => e.includes(x)))).toEqual([]);
    expect(r).toContain('s2-001:disabled-reason');
    expect(r.filter((e) => e.startsWith('s1-001:disabled-reason'))).toEqual([]);
    expect(r.filter((e) => e.includes('too-few-sentences'))).toEqual(expect.arrayContaining(['-:too-few-sentences:23/24']));
  });

  it('id gap: a missing number inside a grade file is an error; an id reused from another file is a duplicate', () => {
    const { data, refs } = dataSet();
    sentencesOf(data, 5).splice(4, 1); // s5-005 gone, 23 left
    expect(only(data, refs, 'id-gap')).toEqual(['-:id-gap:s5-005']);
    const d2 = dataSet();
    (sentencesOf(d2.data, 2)[1] as Obj).id = 's2-001'; // new id equal to an old id
    expect(rules(d2.data, d2.refs)).toContain('s2-001:duplicate-id');
    const d3 = dataSet();
    (sentencesOf(d3.data, 3)[23] as Obj).id = 's3-030'; // 25..29 missing
    expect(only(d3.data, d3.refs, 'id-gap')).toHaveLength(6);
  });
});

describe('dictation schema helpers', () => {
  it('sentence ids versus old word ids', () => {
    expect(['s1-001', 's6-999'].every(isSentenceId)).toBe(true);
    expect(['dog', 's7-001', 's1-01', 'S1-001', 's1-0011', ''].some(isSentenceId)).toBe(false);
  });

  it('the spoken text and the lookup form', () => {
    expect(sentenceText({ words: ['Yes,', 'I', 'can'], end: '!' })).toBe('Yes, I can!');
    expect(lookupForm('Yes,')).toBe('yes');
    expect(lookupForm("I'm")).toBe("i'm");
  });
});
