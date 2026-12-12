/** Words of the grade chip, sheet and question (docs/design/grade-screens.md 2~4절). 5~6학년 get the polite form. Pure. */
import { gradeLabel, gradeToBand, type Grade } from './grade';

const polite = (grade: Grade) => gradeToBand(grade) === '5-6';

export function gradeChipName(grade: Grade): string {
  return `${gradeLabel(grade)}, 학년 바꾸기`;
}

export function gradeSheetNote(grade: Grade): string {
  return polite(grade) ? `지금은 ${gradeLabel(grade)}입니다. 학년을 바꿀까요?` : `지금은 ${gradeLabel(grade)}이야. 어느 학년으로 바꿀까?`;
}

export function gradeKeptNote(grade: Grade): string {
  return polite(grade) ? '별과 기록은 그대로예요' : '별과 기록은 그대로야';
}

export function gradeConfirmTitle(grade: Grade): string {
  return polite(grade) ? `${gradeLabel(grade)}이 맞나요?` : `${gradeLabel(grade)}이 맞아?`;
}

export function gradeConfirmNote(grade: Grade): string {
  return polite(grade)
    ? `${gradeLabel(grade)} 단어로 시작해요. 다르면 바꿀 수 있어요.`
    : `${gradeLabel(grade)} 단어로 놀 거야. 다르면 바꿀 수 있어!`;
}

/** Sticker book line "4학년 스티커 3칸이 비어 있어요"; null when nothing is empty. */
export function emptySlotsNote(grade: Grade, empty: number): string | null {
  return empty > 0 ? `${gradeLabel(grade)} 스티커 ${String(empty)}칸이 비어 있어요` : null;
}
