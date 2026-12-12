import { IconButton } from '../../components/IconButton';
import type { DictationSentence } from '../../data/dictationSchema';
import { selfCheckCounts } from '../../lib/game/dictationInk';
import type { QuestionResult } from '../../lib/game/round';
import type { GradeBand } from '../../lib/grade';
import { DEFAULT_SPEECH_RATE } from '../../lib/speech';
import { useSpeech } from '../../sound/speechContext';
import { SELF_CHECK_TEXT } from '../play/dictation/dictationText';
import './SelfCheckSummary.css';

/**
 * "오늘 쓴 문장 N개" and "스스로 확인한 결과" (dictation-game.md 4-1절 7번, legal memo 2026-12-06 2절): plain numbers with no
 * colour or emoji telling right from wrong, and never called a score or a rate. 5~6학년 also see "처음에 맞았어요 N/M (스스로 확인)".
 */
export function SelfCheckSummary({ results, band }: { results: readonly QuestionResult[]; band: GradeBand }) {
  const { right, second, wrong } = selfCheckCounts(results);
  const cells = [
    { label: SELF_CHECK_TEXT.right, n: right, id: 'right' },
    { label: SELF_CHECK_TEXT.second, n: second, id: 'second' },
    { label: SELF_CHECK_TEXT.wrong, n: wrong, id: 'wrong' },
  ];
  return (
    <div className="self-check" data-testid="self-check-summary">
      <p className="self-check-written" data-testid="sentences-written">
        {SELF_CHECK_TEXT.written(results.length)}
      </p>
      <section className="self-check-card" aria-labelledby="self-check-title">
        <h2 id="self-check-title" className="self-check-title">
          {SELF_CHECK_TEXT.title}
        </h2>
        <ul className="self-check-cells">
          {cells.map((c) => (
            <li key={c.id} className="self-check-cell" data-testid={`self-check-${c.id}`} data-n={c.n}>
              <span className="self-check-n">{c.n}</span>
              <span className="self-check-label">{c.label}</span>
            </li>
          ))}
        </ul>
        <p className="self-check-foot">{band === '5-6' ? SELF_CHECK_TEXT.firstTry(right, results.length) : SELF_CHECK_TEXT.foot}</p>
      </section>
    </div>
  );
}

/** "다시 볼 문장": sentences not right on the first try, each with its sound (1~2학년 picture + English, else English + meaning). */
export function ReviewSentences({ ids, sentences, band }: { ids: readonly string[]; sentences: ReadonlyMap<string, DictationSentence>; band: GradeBand }) {
  const speech = useSpeech();
  const rows = ids.flatMap((id) => {
    const s = sentences.get(id);
    return s ? [s] : [];
  });
  if (rows.length === 0) return null;
  return (
    <section className="self-check-review" data-testid="review-sentences">
      <h2 className="self-check-review-title">{SELF_CHECK_TEXT.reviewTitle}</h2>
      <ul className="self-check-rows">
        {rows.map((s) => {
          const text = `${s.words.join(' ')}${s.end}`;
          return (
            <li key={s.id} className="self-check-row" data-testid="review-sentence">
              {band === '1-2' ? (
                <span className="self-check-row-emoji" role="img" aria-label="그림">
                  {s.emoji}
                </span>
              ) : null}
              <span className="self-check-row-text">
                <span className="self-check-row-en" lang="en">
                  {text}
                </span>
                {band === '1-2' ? null : <span className="self-check-row-ko">{s.ko}</span>}
              </span>
              <IconButton
                icon="sound"
                aria-label={`${text} 듣기`}
                className="self-check-row-sound"
                sound={null}
                onClick={(e) => {
                  e.stopPropagation();
                  void speech.speak(text, DEFAULT_SPEECH_RATE[band]);
                }}
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
