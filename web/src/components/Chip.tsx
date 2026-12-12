import './Chip.css';

interface ChipProps {
  emoji?: string | undefined;
  word: string;
  /** Korean meaning, shown small after the word (3~6학년). */
  meaning?: string | undefined;
  tone: 'known' | 'review';
}

/** Word chip on the result screen. Display only (no press), so the 56px touch rule does not apply. */
export function Chip({ emoji, word, meaning, tone }: ChipProps) {
  return (
    <li className={`chip chip--${tone}`} data-testid={`chip-${tone}`}>
      {emoji ? (
        <span className="chip-emoji" aria-hidden="true">
          {emoji}
        </span>
      ) : null}
      <span className="chip-word" lang="en">
        {word}
      </span>
      {meaning ? <span className="chip-meaning">{meaning}</span> : null}
    </li>
  );
}
