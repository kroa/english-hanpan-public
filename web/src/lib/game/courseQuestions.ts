/**
 * Course unit question types beyond the 4-choice basics (T171): sentence order, listen-and-pick, fill in the blank, and the
 * mixed 10-question round / review round. Pure: randomness comes in as an Rng, no speech, no storage. Nothing the child
 * types or draws is involved: every answer is a tap on a prepared choice.
 */
import type { UnitSentence, UnitWord } from '../../data/courseSchema';
import { shuffle, type Rng } from '../random';
import { buildChoice, type ChoiceQuestion } from './choice';

export interface OrderChip {
  /** Index of the token in the sentence (stable key; equal words have different ids). */
  readonly id: number;
  readonly text: string;
}

/** Tap the word chips in sentence order; the Korean meaning is the prompt. */
export interface OrderQuestion {
  readonly id: string;
  readonly kind: 'order';
  readonly itemType: 'sentence';
  readonly itemId: string;
  /** Korean meaning. */
  readonly prompt: string;
  /** The English sentence, read aloud once it is solved or shown. */
  readonly speak: string;
  /** Shuffled; never already in the right order. */
  readonly chips: readonly OrderChip[];
  /** The right word sequence. */
  readonly answer: readonly string[];
}

export type UnitQuestion = ChoiceQuestion | OrderQuestion;

export const UNIT_ROUND_SIZE = 10;
/** A sentence is used for the order type only when it has this many words (too short is a guess, too long does not fit a phone). */
export const ORDER_MIN_TOKENS = 3;
export const ORDER_MAX_TOKENS = 10;
const BLANK = '____';
const MIN_BLANK_LETTERS = 4;
const MIN_DISTRACTOR_LETTERS = 3;

export const tokenize = (en: string): string[] => en.trim().split(/\s+/).filter((t) => t !== '');
const bare = (token: string): string => token.replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, '');
const isUpper = (text: string): boolean => /^[A-Z]/.test(text);
const capitalize = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/* ---------- sentence order ---------- */

export function buildOrder(sentence: UnitSentence, rng: Rng): OrderQuestion | null {
  const tokens = tokenize(sentence.en);
  if (tokens.length < ORDER_MIN_TOKENS || tokens.length > ORDER_MAX_TOKENS) return null;
  if (new Set(tokens).size === 1) return null;
  let chips = shuffle(
    tokens.map((text, id) => ({ id, text })),
    rng,
  );
  if (chips.every((c, i) => c.text === tokens[i])) chips = [...chips.slice(1), ...chips.slice(0, 1)];
  if (chips.every((c, i) => c.text === tokens[i])) return null;
  return { id: `order:${sentence.id}`, kind: 'order', itemType: 'sentence', itemId: sentence.id, prompt: sentence.ko, speak: sentence.en, chips, answer: tokens };
}

/** `picked` are chip ids in tap order. Right when every position holds a chip with the right word (equal words are interchangeable). */
export function isOrderCorrect(question: OrderQuestion, picked: readonly number[]): boolean {
  if (picked.length !== question.answer.length) return false;
  if (new Set(picked).size !== picked.length) return false;
  return picked.every((id, i) => question.chips.find((c) => c.id === id)?.text === question.answer[i]);
}

/** Chip ids in the right order (the answer shown after the second miss). Equal words take their chips in turn. */
export function orderAnswerIds(question: OrderQuestion): number[] {
  const used = new Set<number>();
  return question.answer.flatMap((text) => {
    const chip = question.chips.find((c) => c.text === text && !used.has(c.id));
    if (!chip) return [];
    used.add(chip.id);
    return [chip.id];
  });
}

/* ---------- listen and pick ---------- */

/** The word is read aloud (never shown); pick the English word you heard. null when fewer than 3 other distinct words exist. */
export function buildListen(target: UnitWord, pool: readonly UnitWord[], rng: Rng): ChoiceQuestion | null {
  return buildChoice({ id: `listen-word:${target.id}`, kind: 'listen-word', itemType: 'word', itemId: target.id, prompt: '들어 보세요', speak: target.en }, target.en, pool.map((w) => ({ id: w.id, text: w.en })), target.id, rng);
}

/* ---------- fill in the blank ---------- */

interface BlankTarget {
  readonly index: number;
  readonly word: UnitWord | null;
}

const singleWord = (w: UnitWord): boolean => !/\s/.test(w.en.trim());

function blankTarget(tokens: readonly string[], words: readonly UnitWord[], only: UnitWord | undefined, rng: Rng): BlankTarget | null {
  const byText = new Map(words.filter(singleWord).map((w) => [w.en.toLowerCase(), w]));
  const order = shuffle(tokens.map((_, i) => i), rng);
  if (only) {
    const i = order.find((idx) => bare(tokens[idx] ?? '').toLowerCase() === only.en.toLowerCase());
    return i === undefined ? null : { index: i, word: only };
  }
  const known = order.find((i) => byText.has(bare(tokens[i] ?? '').toLowerCase()));
  if (known !== undefined) return { index: known, word: byText.get(bare(tokens[known] ?? '').toLowerCase()) ?? null };
  const long = order.find((i) => bare(tokens[i] ?? '').length >= MIN_BLANK_LETTERS);
  return long === undefined ? null : { index: long, word: null };
}

/**
 * One word of the sentence becomes "____"; pick it from 4 choices. The blank is a unit word when the sentence has one (then
 * the result counts for that word), else any word of 4 or more letters. Wrong choices come from the unit's words and sentence
 * words. `only` forces the blank onto one word (review rounds, from the word's example sentence). null when no blank fits.
 */
export function buildBlank(sentence: { readonly id: string; readonly en: string; readonly ko: string }, words: readonly UnitWord[], sentences: readonly { readonly en: string }[], rng: Rng, only?: UnitWord): ChoiceQuestion | null {
  const tokens = tokenize(sentence.en);
  const target = blankTarget(tokens, words, only, rng);
  if (!target) return null;
  const token = tokens[target.index] ?? '';
  const answer = bare(token);
  if (answer === '') return null;
  const lead = token.slice(0, token.indexOf(answer));
  const trail = token.slice(token.indexOf(answer) + answer.length);
  const prompt = tokens.map((t, i) => (i === target.index ? `${lead}${BLANK}${trail}` : t)).join(' ');
  const upper = isUpper(answer);
  const shape = (text: string): string => (upper ? capitalize(text) : text);
  const pool = [
    ...words.filter(singleWord).map((w) => w.en),
    ...sentences.flatMap((s) => tokenize(s.en).map(bare)).filter((t) => t.length >= MIN_DISTRACTOR_LETTERS),
  ].map((t) => ({ id: t.toLowerCase(), text: shape(t.toLowerCase()) }));
  const kept = target.word !== null;
  return buildChoice(
    { id: `fill-blank:${sentence.id}`, kind: 'fill-blank', itemType: kept ? 'word' : 'sentence', itemId: target.word?.id ?? sentence.id, prompt, hint: sentence.ko },
    answer,
    pool,
    answer.toLowerCase(),
    rng,
  );
}

/* ---------- rounds ---------- */

type Slot = 'en-ko' | 'ko-en' | 'sentence' | 'order' | 'blank' | 'listen';

/** How many of each type one round asks for (10). Without speech the listen slots go to the basic word types. */
export const ROUND_MIX: Readonly<Record<Slot, number>> = { 'en-ko': 2, 'ko-en': 1, sentence: 1, order: 2, blank: 2, listen: 2 };
export const ROUND_MIX_NO_SPEECH: Readonly<Record<Slot, number>> = { 'en-ko': 3, 'ko-en': 2, sentence: 1, order: 2, blank: 2, listen: 0 };

export interface RoundOptions {
  /** speechSynthesis exists: listen-and-pick questions may be used. */
  readonly listen: boolean;
}

/** Repeatedly takes from the type with the most left that is not the one just used, so equal types are never next to each other when avoidable. */
export function spreadTypes(groups: readonly (readonly UnitQuestion[])[], rng: Rng): UnitQuestion[] {
  const left = groups.map((g) => shuffle(g, rng));
  const out: UnitQuestion[] = [];
  let last = '';
  for (;;) {
    const open = left.map((g, i) => ({ g, i })).filter(({ g }) => g.length > 0);
    if (open.length === 0) return out;
    const fresh = open.filter(({ g }) => g[0]?.kind !== last);
    const choices = fresh.length > 0 ? fresh : open;
    const most = Math.max(...choices.map(({ g }) => g.length));
    const tied = shuffle(choices.filter(({ g }) => g.length === most), rng);
    const pick = tied[0];
    const next = pick?.g.shift();
    if (!next) return out;
    out.push(next);
    last = next.kind;
  }
}

const compact = (list: readonly (UnitQuestion | null)[]): UnitQuestion[] => list.filter((q): q is UnitQuestion => q !== null);

/**
 * One unit round of up to UNIT_ROUND_SIZE questions mixing 6 types (4-choice word en->ko and ko->en, sentence meaning,
 * sentence order, fill in the blank, listen and pick). A type that cannot be built is replaced by more basic word questions.
 * Fewer than 10 only when the unit is too small. The listen type is left out when `listen` is false.
 */
export function buildUnitRound(words: readonly UnitWord[], sentences: readonly UnitSentence[], rng: Rng, options: RoundOptions): UnitQuestion[] {
  const mix = options.listen ? ROUND_MIX : ROUND_MIX_NO_SPEECH;
  const wordQueue = shuffle(words, rng);
  const sentenceQueue = shuffle(sentences, rng);
  let w = 0;
  let s = 0;
  const nextWord = (): UnitWord | undefined => wordQueue[w++];
  const nextSentence = (): UnitSentence | undefined => (sentenceQueue.length === 0 ? undefined : sentenceQueue[s++ % sentenceQueue.length]);
  const groups: Record<Slot, UnitQuestion[]> = { 'en-ko': [], 'ko-en': [], sentence: [], order: [], blank: [], listen: [] };
  const wordGroup = (slot: 'en-ko' | 'ko-en' | 'listen') => {
    for (let n = 0; n < mix[slot]; n++) {
      const word = nextWord();
      if (!word) return;
      const q = slot === 'listen' ? buildListen(word, words, rng) : buildChoice(...wordArgs(word, slot === 'en-ko', words), rng);
      if (q) groups[slot].push(q);
    }
  };
  const sentenceGroup = (slot: 'sentence' | 'order' | 'blank') => {
    const tries = sentenceQueue.length;
    for (let n = 0, t = 0; n < mix[slot] && t < tries; t++) {
      const sentence = nextSentence();
      if (!sentence) return;
      const q = slot === 'order' ? buildOrder(sentence, rng) : slot === 'blank' ? buildBlank(sentence, words, sentences, rng) : buildChoice(...sentenceArgs(sentence, sentences), rng);
      if (q && !groups[slot].some((x) => x.id === q.id)) {
        groups[slot].push(q);
        n++;
      }
    }
  };
  wordGroup('en-ko');
  wordGroup('ko-en');
  wordGroup('listen');
  sentenceGroup('order');
  sentenceGroup('blank');
  sentenceGroup('sentence');
  let count = Object.values(groups).reduce((sum, g) => sum + g.length, 0);
  // Fill a missing type with more basic word questions from the words not used yet.
  for (let guard = 0; count < UNIT_ROUND_SIZE && guard < words.length; guard++) {
    const word = nextWord();
    if (!word) break;
    const q = buildChoice(...wordArgs(word, guard % 2 === 0, words), rng);
    if (q) {
      groups[guard % 2 === 0 ? 'en-ko' : 'ko-en'].push(q);
      count++;
    }
  }
  return spreadTypes(Object.values(groups), rng).slice(0, UNIT_ROUND_SIZE);
}

/* ---------- review ---------- */

export const REVIEW_ROUND_SIZE = 10;

/**
 * A review round from missed word ids (oldest first): one question per word, at most REVIEW_ROUND_SIZE, types rotating over
 * en->ko, ko->en, listen (when `listen`) and fill in the blank (when the word has an example sentence). Ids not in `pool` are
 * skipped. Wrong choices come from `pool`.
 */
export function buildReviewRound(reviewIds: readonly string[], pool: readonly UnitWord[], rng: Rng, options: RoundOptions): UnitQuestion[] {
  const byId = new Map(pool.map((word) => [word.id, word]));
  const picked = [...new Set(reviewIds)].map((id) => byId.get(id)).filter((word): word is UnitWord => word !== undefined).slice(0, REVIEW_ROUND_SIZE);
  const types: Slot[] = options.listen ? ['en-ko', 'listen', 'blank', 'ko-en'] : ['en-ko', 'blank', 'ko-en'];
  const out = picked.map((word, i) => {
    const slot = types[i % types.length] ?? 'en-ko';
    const q =
      slot === 'listen'
        ? buildListen(word, pool, rng)
        : slot === 'blank' && word.exampleEn !== undefined
          ? buildBlank({ id: word.id, en: word.exampleEn, ko: word.exampleKo ?? '' }, pool, [], rng, word)
          : null;
    return q ?? buildChoice(...wordArgs(word, slot !== 'ko-en', pool), rng);
  });
  const made = compact(out);
  return spreadTypes([...new Set(made.map((q) => q.kind))].map((kind) => made.filter((q) => q.kind === kind)), rng);
}

function wordArgs(word: UnitWord, toKo: boolean, pool: readonly UnitWord[]): ChoiceArgs {
  const kind = toKo ? 'word-en-ko' : 'word-ko-en';
  const show = (x: UnitWord) => (toKo ? x.ko : x.en);
  return [{ id: `${kind}:${word.id}`, kind, itemType: 'word', itemId: word.id, prompt: toKo ? word.en : word.ko, ...(toKo ? { speak: word.en } : {}) }, show(word), pool.map((x) => ({ id: x.id, text: show(x) })), word.id];
}

function sentenceArgs(sentence: UnitSentence, pool: readonly UnitSentence[]): ChoiceArgs {
  return [{ id: `sentence-en-ko:${sentence.id}`, kind: 'sentence-en-ko', itemType: 'sentence', itemId: sentence.id, prompt: sentence.en, speak: sentence.en }, sentence.ko, pool.map((x) => ({ id: x.id, text: x.ko })), sentence.id];
}

type ChoiceArgs = [Parameters<typeof buildChoice>[0], string, { id: string; text: string }[], string];
