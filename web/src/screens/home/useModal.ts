import { useEffect, useRef, type RefObject } from 'react';

/** Open dialogs; the page scroll lock lasts until the last one is gone (the question hands over to the sheet). */
let open = 0;
let savedOverflow = '';

const FOCUSABLE = 'button:not(:disabled):not([tabindex="-1"])';

/**
 * Keyboard and scroll rules shared by the grade sheet and the grade question: Tab stays inside, the page behind does not
 * scroll, Esc calls `onEscape` (null: Esc does nothing, the question must be answered). Focus placement is up to the caller.
 */
export function useModal(ref: RefObject<HTMLElement | null>, onEscape: (() => void) | null): void {
  const escape = useRef(onEscape);
  useEffect(() => {
    escape.current = onEscape;
  }, [onEscape]);

  useEffect(() => {
    if (open === 0) {
      savedOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    open += 1;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        escape.current?.();
        return;
      }
      if (e.key !== 'Tab') return;
      const focusable = [...(ref.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])];
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) return;
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === ref.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      open -= 1;
      if (open === 0) document.body.style.overflow = savedOverflow;
    };
  }, [ref]);
}
