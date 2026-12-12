import { useEffect, useRef } from 'react';

interface LetterKeyHandlers {
  onLetter: (letter: string) => void;
  onErase: () => void;
  onSubmit: () => void;
}

/** Sentence dictation (ADR 0018 PR4): the space bar types a space; `strict` (grade 6) keeps capitals and passes `' , . ? !`. */
export interface SentenceKeys {
  readonly strict: boolean;
}

/** Which physical key becomes which typed text (null = left to the browser). Pure, for the hook and its tests. */
export function physicalKey(key: string, sentence: SentenceKeys | null): string | null {
  if (/^[a-zA-Z]$/.test(key)) return sentence?.strict ? key : key.toLowerCase();
  if (!sentence) return null;
  if (key === ' ') return ' ';
  if (sentence.strict && /^[',.?!]$/.test(key)) return key;
  return null;
}

/**
 * A physical keyboard for the dictation games (ADR 0013 9절): `keydown` on the window, a~z (capitals count as lowercase unless
 * the sentence mode is strict), Backspace and Enter, and in the sentence mode the space bar and grade 6 marks. No text field is
 * involved. Keys with Ctrl/Meta/Alt are left to the browser, and Enter or Space while a button has the focus is left to that
 * button (it already clicks).
 */
export function useLetterKeys(enabled: boolean, handlers: LetterKeyHandlers, sentence: SentenceKeys | null = null): void {
  const ref = useRef(handlers);
  const mode = useRef(sentence);
  useEffect(() => {
    ref.current = handlers;
    mode.current = sentence;
  });
  useEffect(() => {
    if (!enabled) return undefined;
    const onButton = (e: KeyboardEvent) => e.target instanceof HTMLElement && e.target.closest('button, a[href]') !== null;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
      if (e.key === 'Backspace') {
        e.preventDefault();
        ref.current.onErase();
        return;
      }
      if (e.key === 'Enter') {
        if (onButton(e)) return;
        ref.current.onSubmit();
        return;
      }
      if (e.key === ' ' && onButton(e)) return;
      const typed = physicalKey(e.key, mode.current);
      if (typed === null) return;
      if (typed === ' ') e.preventDefault(); // no page scroll
      ref.current.onLetter(typed);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [enabled]);
}
