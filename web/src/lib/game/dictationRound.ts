/**
 * Building one sentence-dictation round (ADR 0017 14-6·14-8, ADR 0018 7절: sentences only, no cards, dictation-game.md 3-3·5절). Pure: the sentences come in already
 * loaded (dictationSource) and the randomness as an Rng, so the same seed builds the same round. The homophone filter is a
 * data check in CI (validateDictation); here only `disabled`, the grade and repeated ids/texts are looked at.
 */
import { sentenceText, type DictationSentence } from '../../data/dictationSchema';
import type { Grade } from '../grade';
import { shuffle, type Rng } from '../random';
import { DICTATION_CONFIG, type DictationConfig, type DictationQuestion } from './dictation';
import { REVIEW_PER_ROUND, pickReviewSentences } from './review';

export interface CreateDictationInput {
  readonly grade: Grade;
  /** The grade's sentences, and the grade below's when the screen loaded them (used only to top up). */
  readonly sentences: readonly DictationSentence[];
  /** The pack picked on the home screen: its sentences come first. */
  readonly packId?: string | undefined;
  /** Word ids of that pack (a sentence whose `wordIds` meet them counts as linked). */
  readonly packWordIds?: ReadonlySet<string> | undefined;
  /** The profile's review list (oldest first). Old word ids and other grades' sentences are skipped. */
  readonly review?: readonly string[] | undefined;
  readonly rng: Rng;
  /** Defaults to DICTATION_CONFIG[grade]. */
  readonly config?: DictationConfig | undefined;
}

export type CreateDictationResult =
  | { readonly ok: true; readonly questions: readonly DictationQuestion[] }
  | { readonly ok: false; readonly reason: 'not_enough' };

/** A sentence that can be asked: not disabled. Repeated ids keep the first one. */
export function dictationEligible(sentences: readonly DictationSentence[], grade: Grade): DictationSentence[] {
  const seen = new Set<string>();
  return sentences.filter((s) => {
    if (s.grade !== grade || s.disabled === true || seen.has(s.id)) return false;
    seen.add(s.id);
    return true;
  });
}

function linkedTo(s: DictationSentence, packId: string | undefined, packWordIds: ReadonlySet<string> | undefined): boolean {
  if (packId !== undefined && s.packId === packId) return true;
  return packWordIds !== undefined && (s.wordIds ?? []).some((id) => packWordIds.has(id));
}

/**
 * One round (ADR 0017 14-6): sentences of the grade (not disabled), the picked pack's sentences first, then the grade's
 * others, then the grade below (never above). No sentence (id or text) twice. The first sentence is one of the shortest
 * of the grade (of the pack's, when a pack is picked). Review sentences (current grade only, at most REVIEW_PER_ROUND[grade]) take places in the front half,
 * after the first one. Not enough sentences: `{ ok: false, reason: 'not_enough' }` (the screen shows a Mongle note).
 */
export function createDictationRound(input: CreateDictationInput): CreateDictationResult {
  const { grade, rng } = input;
  const config = input.config ?? DICTATION_CONFIG[grade];
  const count = config.questionCount;
  const own = dictationEligible(input.sentences, grade);
  const lower = grade > 1 ? dictationEligible(input.sentences, (grade - 1) as Grade) : [];

  const reviewed = pickReviewSentences(input.review, own, Math.min(REVIEW_PER_ROUND[grade], count - 1));
  const taken = new Set(reviewed.map((s) => s.id));
  const texts = new Set(reviewed.map((s) => sentenceText(s).toLowerCase()));

  const linked = (s: DictationSentence) => linkedTo(s, input.packId, input.packWordIds);
  const order = [
    ...shuffle(own.filter(linked), rng),
    ...shuffle(
      own.filter((s) => !linked(s)),
      rng,
    ),
    ...shuffle(lower, rng),
  ];
  const fresh: DictationSentence[] = [];
  for (const s of order) {
    const text = sentenceText(s).toLowerCase();
    if (taken.has(s.id) || texts.has(text)) continue;
    taken.add(s.id);
    texts.add(text);
    fresh.push(s);
  }
  const need = count - reviewed.length;
  if (fresh.length < need) return { ok: false, reason: 'not_enough' };

  // The opener: one of the shortest of the picked pack's sentences of the grade (without a pack, or none linked: of the grade's
  // sentences; with none of the grade left: of whatever is there), so the round starts easy and still on the pack.
  const ownFresh = fresh.filter((s) => s.grade === grade);
  const linkedFresh = ownFresh.filter(linked);
  const openerPool = linkedFresh.length > 0 ? linkedFresh : ownFresh.length > 0 ? ownFresh : fresh;
  const fewest = Math.min(...openerPool.map((s) => s.words.length));
  const opener = openerPool.find((s) => s.words.length === fewest);
  const rest = fresh.filter((s) => s !== opener).slice(0, need - 1);
  const picked = opener ? [opener, ...shuffle(rest, rng)] : rest;

  // Review sentences go to distinct places among 1..front (the front half; place 0 is the opener).
  const front = Math.max(reviewed.length, Math.ceil(count / 2));
  const places = shuffle(
    Array.from({ length: front }, (_, i) => i + 1),
    rng,
  )
    .slice(0, reviewed.length)
    .sort((a, b) => a - b);
  const ordered: DictationQuestion[] = [];
  const queue = [...picked];
  const reviewQueue = [...reviewed];
  for (let i = 0; i < count; i += 1) {
    const next = places.includes(i) ? reviewQueue.shift() : queue.shift();
    if (next) ordered.push({ sentence: next, review: places.includes(i) });
  }
  return { ok: true, questions: ordered };
}
