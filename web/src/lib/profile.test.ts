import { describe, expect, it } from 'vitest';
import { changeNickname, checkNickname, changeGrade, confirmCurrentGrade, createProfile, needsGradeConfirm, nicknameLength, setupProblems, SETUP_PROBLEM_TEXT } from './profile';

describe('checkNickname', () => {
  it.each([
    ['', 'empty'],
    ['   ', 'empty'],
    ['\t\n', 'empty'],
    ['가나다라마바사아자', 'too_long'],
    ['abcdefghi', 'too_long'],
    [' 가나다라마바사아자 ', 'too_long'],
  ] as const)('rejects %j (%s)', (input, reason) => {
    expect(checkNickname(input)).toEqual({ ok: false, reason });
  });

  it.each([
    ['가', '가'],
    ['a', 'a'],
    ['가나다라마바사아', '가나다라마바사아'],
    ['abcdefgh', 'abcdefgh'],
    ['  몽글 ', '몽글'],
    [' 가나다라마바사아 ', '가나다라마바사아'],
    ['별🌟', '별🌟'],
  ])('accepts %j as %j', (input, value) => {
    expect(checkNickname(input)).toEqual({ ok: true, value });
  });

  it('counts an emoji as one character', () => {
    expect(nicknameLength('🐶🐱')).toBe(2);
    expect(checkNickname('🐶🐶🐶🐶🐶🐶🐶🐶').ok).toBe(true);
    expect(checkNickname('🐶🐶🐶🐶🐶🐶🐶🐶🐶').ok).toBe(false);
  });
});

describe('createProfile', () => {
  const now = new Date('2026-11-22T01:02:03.000Z');
  it('trims the nickname and stamps createdAt', () => {
    expect(createProfile({ nickname: ' 콩 ', grade: 2, now, id: 'id-1' })).toEqual({
      id: 'id-1',
      nickname: '콩',
      grade: 2,
      ageBand: 'elem-2',
      createdAt: '2026-11-22T01:02:03.000Z',
    });
  });
  it('refuses an invalid nickname', () => {
    expect(createProfile({ nickname: ' ', grade: 2, now, id: 'id-1' })).toBeNull();
  });
});

describe('setupProblems', () => {
  it('lists every missing piece in display order', () => {
    expect(setupProblems('', null)).toEqual(['nickname_empty', 'grade_missing']);
    expect(setupProblems('가나다라마바사아자', 4)).toEqual(['nickname_too_long']);
    expect(setupProblems('콩', null)).toEqual(['grade_missing']);
    expect(setupProblems('콩', 6)).toEqual([]);
  });
  it('has kind, plain text for each problem', () => {
    expect(SETUP_PROBLEM_TEXT.nickname_too_long).toBe('별명은 8글자까지야');
    for (const text of Object.values(SETUP_PROBLEM_TEXT)) {
      expect(text).not.toMatch(/틀렸|안 ?돼|오류|에러/);
    }
  });
});

describe('grade confirmation (T84)', () => {
  const base = { id: 'a', nickname: '콩', grade: 4 as const, ageBand: 'elem-4' as const, createdAt: '2026-11-22T00:00:00.000Z' };
  it('needsGradeConfirm is true only with the flag', () => {
    expect(needsGradeConfirm(base)).toBe(false);
    expect(needsGradeConfirm({ ...base, confirmGrade: true })).toBe(true);
  });
  it('confirmCurrentGrade keeps the grade and drops the flag', () => {
    expect(confirmCurrentGrade({ ...base, confirmGrade: true })).toEqual(base);
    expect(confirmCurrentGrade(base)).toEqual(base);
  });
  it('changeGrade replaces the grade, drops the flag, keeps the rest', () => {
    expect(changeGrade({ ...base, confirmGrade: true }, 1)).toEqual({ ...base, grade: 1, ageBand: 'elem-1' });
    expect(changeGrade(base, 6)).toEqual({ ...base, grade: 6, ageBand: 'elem-6' });
    expect(changeGrade({ ...base, confirmGrade: true }, 4)).toEqual(base);
  });
});

describe('changeNickname', () => {
  const p = { id: 'a', nickname: '콩이', grade: 4, ageBand: 'elem-4', createdAt: '2026-11-22T00:00:00.000Z' } as const;
  it('changes only the nickname (trimmed) and keeps id, band, grade and time', () => {
    expect(changeNickname(p, '  별  ')).toEqual({ ok: true, profile: { ...p, nickname: '별' } });
  });
  it('accepts 1 and 8 characters (code points) and refuses 0 and 9', () => {
    expect(changeNickname(p, 'ㄱ').ok).toBe(true);
    expect(changeNickname(p, '가나다라마바사아').ok).toBe(true);
    expect(changeNickname(p, '😀😀😀😀😀😀😀😀').ok).toBe(true);
    expect(changeNickname(p, '')).toEqual({ ok: false, reason: 'empty' });
    expect(changeNickname(p, '   ')).toEqual({ ok: false, reason: 'empty' });
    expect(changeNickname(p, '가나다라마바사아자')).toEqual({ ok: false, reason: 'too_long' });
  });
  it('keeps the confirmation flag and other fields of a migrated profile', () => {
    expect(changeNickname({ ...p, confirmGrade: true }, '별')).toEqual({ ok: true, profile: { ...p, nickname: '별', confirmGrade: true } });
  });
});
