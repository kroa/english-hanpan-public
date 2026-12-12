import { describe, expect, it } from 'vitest';
import { GRADES } from './grade';
import {
  emptySlotsNote,
  gradeChipName,
  gradeConfirmNote,
  gradeConfirmTitle,
  gradeKeptNote,
  gradeSheetNote,
} from './gradeCopy';

describe('grade copy (grade-screens.md 2~4절)', () => {
  it('the chip is named "N학년, 학년 바꾸기" for every grade', () => {
    expect(GRADES.map(gradeChipName)).toEqual(['1학년, 학년 바꾸기', '2학년, 학년 바꾸기', '3학년, 학년 바꾸기', '4학년, 학년 바꾸기', '5학년, 학년 바꾸기', '6학년, 학년 바꾸기']);
  });

  it('1~4학년 talk casually, 5~6학년 politely (boundary 4 | 5)', () => {
    expect(gradeSheetNote(3)).toBe('지금은 3학년이야. 어느 학년으로 바꿀까?');
    expect(gradeSheetNote(4)).toBe('지금은 4학년이야. 어느 학년으로 바꿀까?');
    expect(gradeSheetNote(5)).toBe('지금은 5학년입니다. 학년을 바꿀까요?');
    expect(gradeSheetNote(6)).toBe('지금은 6학년입니다. 학년을 바꿀까요?');
    expect(gradeKeptNote(4)).toBe('별과 기록은 그대로야');
    expect(gradeKeptNote(5)).toBe('별과 기록은 그대로예요');
    expect(gradeConfirmTitle(4)).toBe('4학년이 맞아?');
    expect(gradeConfirmTitle(6)).toBe('6학년이 맞나요?');
    expect(gradeConfirmNote(4)).toBe('4학년 단어로 놀 거야. 다르면 바꿀 수 있어!');
    expect(gradeConfirmNote(6)).toBe('6학년 단어로 시작해요. 다르면 바꿀 수 있어요.');
  });

  it('the empty-slot line only appears while something is empty', () => {
    expect(emptySlotsNote(4, 3)).toBe('4학년 스티커 3칸이 비어 있어요');
    expect(emptySlotsNote(4, 1)).toBe('4학년 스티커 1칸이 비어 있어요');
    expect(emptySlotsNote(4, 0)).toBeNull();
  });
});
