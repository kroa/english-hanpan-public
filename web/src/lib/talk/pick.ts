/**
 * Which conversation scenes a child sees, and which one the home card opens next. Pure (ADR 0010, ADR 0012).
 * A scene has a school year; a child sees the scenes of the same mood group (1-2 / 3-4 / 5-6) whose year is at or
 * below the child's own grade, own grade first.
 */
import type { TalkSceneMeta } from '../../data/talkSchema';
import { gradeToBand, type Grade } from '../grade';
import type { TalkStat } from '../learning';

/**
 * Scenes of the same mood group with a school year <= the child's grade (a grade without scenes of its own
 * falls back to the years below it). The child's own year comes first, then the lower years from the highest
 * down; inside one year by `order`. Does not mutate the input.
 */
export function scenesForGrade(scenes: readonly TalkSceneMeta[], grade: Grade): TalkSceneMeta[] {
  const band = gradeToBand(grade);
  return scenes
    .filter((s) => s.grade <= grade && gradeToBand(s.grade) === band)
    .sort((a, b) => b.grade - a.grade || a.order - b.order);
}

/**
 * The scene the home card opens: the first scene of the child's list (scenesForGrade order) with no record in `talks`;
 * when all are done, the one finished longest ago (`last` day, ties in catalog order). null = no scene.
 */
export function pickTalkScene(
  scenes: readonly TalkSceneMeta[],
  grade: Grade,
  talks: Readonly<Record<string, TalkStat>> | undefined,
): TalkSceneMeta | null {
  const list = scenesForGrade(scenes, grade);
  const fresh = list.find((s) => talks?.[s.id] === undefined);
  if (fresh) return fresh;
  let oldest: TalkSceneMeta | null = null;
  for (const s of list) {
    const last = talks?.[s.id]?.last ?? '';
    if (oldest === null || last < (talks?.[oldest.id]?.last ?? '')) oldest = s;
  }
  return oldest;
}

/**
 * Home card: the next scene of the child's grade among the scenes that can be started now. When the grade has none
 * (free plan with limits on: only the taster is open, and it is a 3rd-grade scene) the first open scene of any grade.
 */
export function pickHomeTalk(
  scenes: readonly TalkSceneMeta[],
  grade: Grade,
  talks: Readonly<Record<string, TalkStat>> | undefined,
  isOpen: (sceneId: string) => boolean,
): TalkSceneMeta | null {
  const open = scenes.filter((s) => isOpen(s.id));
  return pickTalkScene(open, grade, talks) ?? [...open].sort((a, b) => a.grade - b.grade || a.order - b.order)[0] ?? null;
}
