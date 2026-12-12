/** The single child profile: nickname + age band only. Pure. */
import { bandOfGrade, canChangeAgeBand, gradeOfBand, type AgeBand } from './ageBand';
import type { Grade } from './grade';

export interface Profile {
  readonly id: string;
  readonly nickname: string;
  /** Derived from `ageBand` (never stored): elem-N -> N, other bands -> 6. */
  readonly grade: Grade;
  /** The one stored value (ADR 0019). Never sent to a server. */
  readonly ageBand: AgeBand;
  /** ISO 8601 timestamp. */
  readonly createdAt: string;
  /** Present only after a storage migration set the grade and the child has not answered "is this your grade?" yet. */
  readonly confirmGrade?: true;
}

export const NICKNAME_MIN = 1;
export const NICKNAME_MAX = 8;

/** Characters as a child sees them: code points, so an emoji or a Hangul syllable counts as one. */
export function nicknameLength(value: string): number {
  return Array.from(value).length;
}

export function normalizeNickname(value: string): string {
  return value.trim();
}

export type NicknameCheck =
  | { readonly ok: true; readonly value: string }
  | { readonly ok: false; readonly reason: 'empty' | 'too_long' };

export function checkNickname(input: string): NicknameCheck {
  const value = normalizeNickname(input);
  const length = nicknameLength(value);
  if (length < NICKNAME_MIN) return { ok: false, reason: 'empty' };
  if (length > NICKNAME_MAX) return { ok: false, reason: 'too_long' };
  return { ok: true, value };
}

export function createProfile(input: {
  nickname: string;
  grade: Grade;
  now: Date;
  id: string;
  /** First-run choice of a non-elementary band (middle/high/adult); the grade then follows the band. Omitted = the elementary grade. */
  ageBand?: AgeBand;
}): Profile | null {
  const check = checkNickname(input.nickname);
  if (!check.ok) return null;
  const ageBand = input.ageBand ?? bandOfGrade(input.grade);
  return { id: input.id, nickname: check.value, grade: gradeOfBand(ageBand), ageBand, createdAt: input.now.toISOString() };
}

/** Changes the grade and clears the one-time confirmation. Same grade: only clears the confirmation. */
export function changeGrade(profile: Profile, grade: Grade): Profile {
  const { id, nickname, createdAt } = profile;
  return { id, nickname, grade, ageBand: bandOfGrade(grade), createdAt };
}

export type NicknameChange =
  | { readonly ok: true; readonly profile: Profile }
  | { readonly ok: false; readonly reason: 'empty' | 'too_long' };

/** Changes only the nickname, with the same check as first-run setup (`checkNickname`). Band, grade, id and the rest stay. */
export function changeNickname(profile: Profile, input: string): NicknameChange {
  const check = checkNickname(input);
  if (!check.ok) return check;
  return { ok: true, profile: { ...profile, nickname: check.value } };
}

/** Plain words for a refused nickname in the settings screens (the setup screen has its own, child-voiced text). */
export const NICKNAME_CHANGE_TEXT: Readonly<Record<'empty' | 'too_long', string>> = {
  empty: '별명을 적어 주세요',
  too_long: `별명은 ${NICKNAME_MAX}글자까지예요`,
};

/**
 * The only way to change the age band (T166b, security 2026-12-12): the rule check and the change are one function, so a
 * caller cannot skip `canChangeAgeBand`. Returns null when the change is not allowed (for example elementary -> adult
 * without the parent screen unlocked). The grade follows the band; stars, stickers and items live in progress and are untouched.
 */
export function changeAgeBandChecked(profile: Profile, ageBand: AgeBand, parentUnlocked: boolean): Profile | null {
  if (!canChangeAgeBand(profile.ageBand, ageBand, parentUnlocked)) return null;
  const { id, nickname, createdAt } = profile;
  return { id, nickname, grade: gradeOfBand(ageBand), ageBand, createdAt };
}

/**
 * "Yes, that is my grade": clears the confirmation flag. Saving the result with AppStore.saveProfile also deletes the
 * migration backup of the old profile (ADR 0012 section 5, T108); `changeGrade` does the same.
 */
export function confirmCurrentGrade(profile: Profile): Profile {
  return changeGrade(profile, profile.grade);
}

export function needsGradeConfirm(profile: Profile): boolean {
  return profile.confirmGrade === true;
}

export type SetupProblem = 'nickname_empty' | 'nickname_too_long' | 'grade_missing';

/** Every reason the setup form cannot be submitted yet, in display order. */
export function setupProblems(nickname: string, grade: Grade | null): SetupProblem[] {
  const problems: SetupProblem[] = [];
  const check = checkNickname(nickname);
  if (!check.ok) problems.push(check.reason === 'empty' ? 'nickname_empty' : 'nickname_too_long');
  if (grade === null) problems.push('grade_missing');
  return problems;
}

/** Plain words for children (docs/design/setup-and-grade-theme.md 1절). */
export const SETUP_PROBLEM_TEXT: Readonly<Record<SetupProblem, string>> = {
  nickname_empty: '별명을 적어 줘!',
  nickname_too_long: `별명은 ${NICKNAME_MAX}글자까지야`,
  grade_missing: '몇 학년인지 골라 줘!',
};
