import type { Grade } from '../../lib/grade';
import './MeaningStrip.css';

interface MeaningStripProps {
  /** The sentence's Korean meaning, shown as it is. */
  readonly ko: string;
  readonly grade: Grade;
  /** The spring pop when a sentence opens; off for the later steps of the same sentence. */
  readonly pop?: boolean;
}

/**
 * The Korean meaning of the sentence, above the notebook (dictation-game.md 2-2절, ADR 0018 개정 1 B). Pure display: it knows
 * nothing of the strokes. Grades 1~2 get a speech-bubble tail, grades 3~6 a "뜻" chip; the screen reader hears "뜻: ...".
 */
export function MeaningStrip({ ko, grade, pop = true }: MeaningStripProps) {
  return (
    <p className="meaning-strip" data-testid="meaning-strip" data-grade={grade} data-pop={pop ? 'true' : undefined}>
      {grade <= 2 ? <span className="meaning-strip-tail" aria-hidden="true" /> : <span className="meaning-strip-chip" aria-hidden="true">뜻</span>}
      <span className="sr-only">뜻: </span>
      <span className="meaning-strip-text" data-testid="dictation-ko">
        {ko}
      </span>
    </p>
  );
}
