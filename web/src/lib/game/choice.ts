/**
 * Letter-based 4-choice questions for course units (ADR 0019 4절). Pure: randomness comes in as an Rng.
 * Words go English -> Korean and Korean -> English; sentences go English -> Korean. Wrong options come from the same unit.
 */
import type { UnitSentence, UnitWord } from '../../data/courseSchema';
import { shuffle, type Rng } from '../random';

export type ChoiceKind = 'word-en-ko' | 'word-ko-en' | 'sentence-en-ko';

export interface ChoiceQuestion {
  readonly id: string;
  readonly kind: ChoiceKind;
  /** The word or sentence id (results are saved by it). */
  readonly itemId: string;
  readonly prompt: string;
  /** English text to read aloud, when the prompt is English. */
  readonly speak?: string;
  readonly options: readonly [string, string, string, string];
  readonly answer: 0 | 1 | 2 | 3;
}

interface Item {
  readonly id: string;
  readonly en: string;
  readonly ko: string;
}

function build(kind: ChoiceKind, target: Item, pool: readonly Item[], rng: Rng): ChoiceQuestion | null {
  const toKo = kind !== 'word-ko-en';
  const show = (i: Item) => (toKo ? i.ko : i.en);
  const answerText = show(target);
  const seen = new Set([answerText]);
  const wrong: string[] = [];
  for (const item of shuffle(pool, rng)) {
    const text = show(item);
    if (item.id === target.id || seen.has(text)) continue;
    seen.add(text);
    wrong.push(text);
    if (wrong.length === 3) break;
  }
  if (wrong.length < 3) return null;
  const options = shuffle([answerText, ...wrong], rng) as [string, string, string, string];
  return {
    id: `${kind}:${target.id}`,
    kind,
    itemId: target.id,
    prompt: toKo ? target.en : target.ko,
    ...(toKo ? { speak: target.en } : {}),
    options,
    answer: options.indexOf(answerText) as 0 | 1 | 2 | 3,
  };
}

export const UNIT_CHOICE_COUNTS = { enKo: 4, koEn: 4, sentences: 2 } as const;

/** One unit round: 4 word en->ko, 4 word ko->en (other words), 2 sentence en->ko. Fewer when the unit is too small. */
export function buildUnitQuestions(words: readonly UnitWord[], sentences: readonly UnitSentence[], rng: Rng): ChoiceQuestion[] {
  const shuffled = shuffle(words, rng);
  const enKo = shuffled.slice(0, UNIT_CHOICE_COUNTS.enKo);
  const koEn = shuffled.slice(UNIT_CHOICE_COUNTS.enKo, UNIT_CHOICE_COUNTS.enKo + UNIT_CHOICE_COUNTS.koEn);
  const sent = shuffle(sentences, rng).slice(0, UNIT_CHOICE_COUNTS.sentences);
  const out = [
    ...enKo.map((w) => build('word-en-ko', w, words, rng)),
    ...koEn.map((w) => build('word-ko-en', w, words, rng)),
    ...sent.map((s) => build('sentence-en-ko', s, sentences, rng)),
  ];
  return out.filter((q): q is ChoiceQuestion => q !== null);
}

export function isCorrectChoice(question: ChoiceQuestion, picked: number): boolean {
  return picked === question.answer;
}
