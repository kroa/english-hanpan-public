/**
 * Letter-based 4-choice questions for course units (ADR 0019 4절). Pure: randomness comes in as an Rng.
 * Words go English -> Korean and Korean -> English; sentences go English -> Korean. Wrong options come from the same unit.
 */
import type { UnitSentence, UnitWord } from '../../data/courseSchema';
import { shuffle, type Rng } from '../random';

export type ChoiceKind = 'word-en-ko' | 'word-ko-en' | 'sentence-en-ko' | 'listen-word' | 'fill-blank';

export interface ChoiceQuestion {
  readonly id: string;
  readonly kind: ChoiceKind;
  /** The word or sentence id (results are saved by it). */
  readonly itemId: string;
  /** Whether `itemId` is a word id or a sentence id (a result keeps the two apart). */
  readonly itemType: 'word' | 'sentence';
  /** Optional Korean help line under the prompt (fill-in-the-blank shows the sentence meaning). */
  readonly hint?: string;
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

export interface ChoiceHead {
  readonly id: string;
  readonly kind: ChoiceKind;
  readonly itemType: 'word' | 'sentence';
  readonly itemId: string;
  readonly prompt: string;
  readonly speak?: string;
  readonly hint?: string;
}

/**
 * Builds a 4-choice question: the answer plus 3 distinct wrong texts from `pool` (never the item `excludeId`, never a text equal
 * to the answer ignoring case). null when the pool cannot give 3.
 */
export function buildChoice(head: ChoiceHead, answerText: string, pool: readonly { readonly id: string; readonly text: string }[], excludeId: string, rng: Rng): ChoiceQuestion | null {
  const seen = new Set([answerText.toLowerCase()]);
  const wrong: string[] = [];
  for (const item of shuffle(pool, rng)) {
    const key = item.text.toLowerCase();
    if (item.id === excludeId || seen.has(key)) continue;
    seen.add(key);
    wrong.push(item.text);
    if (wrong.length === 3) break;
  }
  if (wrong.length < 3) return null;
  const options = shuffle([answerText, ...wrong], rng) as [string, string, string, string];
  return { ...head, options, answer: options.indexOf(answerText) as 0 | 1 | 2 | 3 };
}

function build(kind: ChoiceKind, target: Item, pool: readonly Item[], rng: Rng): ChoiceQuestion | null {
  const toKo = kind !== 'word-ko-en';
  const show = (i: Item) => (toKo ? i.ko : i.en);
  return buildChoice(
    { id: `${kind}:${target.id}`, kind, itemType: kind === 'sentence-en-ko' ? 'sentence' : 'word', itemId: target.id, prompt: toKo ? target.en : target.ko, ...(toKo ? { speak: target.en } : {}) },
    show(target),
    pool.map((i) => ({ id: i.id, text: show(i) })),
    target.id,
    rng,
  );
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
