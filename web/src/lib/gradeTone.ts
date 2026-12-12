/** Grade-band wording (docs/design/setup-and-grade-theme.md 2절: tone is a copy table, not a token). Pure. */
import type { GradeBand } from './grade';

export interface GradeTone {
  /** Home greeting under "{nickname}, 안녕!". */
  readonly homeGreeting: string;
  /** Short call to action, e.g. on the "today" button. */
  readonly cheer: string;
}

export const GRADE_TONE: Readonly<Record<GradeBand, GradeTone>> = {
  '1-2': { homeGreeting: '오늘도 몽글이랑 같이 놀자!', cheer: '해 보자!' },
  '3-4': { homeGreeting: '오늘도 한 판 해 볼까?', cheer: '가 보자!' },
  '5-6': { homeGreeting: '오늘의 기록에 도전해 볼까?', cheer: '도전!' },
};

export function gradeTone(grade: GradeBand): GradeTone {
  return GRADE_TONE[grade];
}
