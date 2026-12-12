import { AnimatePresence, motion } from 'framer-motion';
import { useId, useLayoutEffect, useRef } from 'react';
import { Button } from '../../components/Button';
import { Icon } from '../../components/Icon';
import type { VoiceTone } from '../../lib/voiceTone';
import './VoiceGuideSheet.css';

interface VoiceGuideSheetProps {
  open: boolean;
  tone: VoiceTone;
  reduceMotion: boolean;
  /** "말해 볼래요": only now may the microphone be asked for. */
  onYes: () => void;
  /** "안 할래요" or Esc. No tap-outside close (명시 버튼만). */
  onNo: () => void;
}

/**
 * 권한 요청 직전 안내 (표시 정책, speak-practice-screens.md 3절): bottom sheet, first "말해 보기" of a round.
 * Focus starts on "말해 볼래요" and is trapped between the two buttons.
 */
export function VoiceGuideSheet({ open, tone, reduceMotion, onYes, onNo }: VoiceGuideSheetProps) {
  const titleId = useId();
  const bodyId = useId();
  const sheetRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onNo();
        return;
      }
      if (e.key !== 'Tab') return;
      const buttons = [...(sheetRef.current?.querySelectorAll('button') ?? [])];
      const first = buttons[0];
      const last = buttons[buttons.length - 1];
      if (!first || !last) return;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onNo]);

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          className="voice-sheet-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: 0.16 } }}
          exit={{ opacity: 0, transition: { duration: 0.16 } }}
          onClick={(e) => {
            e.stopPropagation();
          }}
        >
          <motion.div
            ref={sheetRef}
            className="voice-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={bodyId}
            data-testid="voice-guide"
            initial={reduceMotion ? { opacity: 0 } : { y: '100%' }}
            animate={
              reduceMotion
                ? { opacity: 1, transition: { duration: 0.16 } }
                : { y: 0, transition: { duration: 0.28, ease: [0.34, 1.56, 0.64, 1] } }
            }
            exit={reduceMotion ? { opacity: 0, transition: { duration: 0.16 } } : { y: '100%', transition: { duration: 0.16, ease: [0.22, 1, 0.36, 1] } }}
          >
            <motion.span
              className="voice-sheet-icon"
              initial={reduceMotion ? false : { scale: 0.8 }}
              animate={{ scale: 1, transition: { delay: 0.08, duration: 0.28, ease: [0.34, 1.56, 0.64, 1] } }}
            >
              <Icon name="mic" size={32} />
            </motion.span>
            <h2 id={titleId} className="voice-sheet-title">
              {tone.guideTitle}
            </h2>
            <p id={bodyId} className="voice-sheet-body" data-testid="voice-guide-body">
              {tone.guideBody}
            </p>
            {tone.guideNote ? <p className="voice-sheet-note">{tone.guideNote}</p> : null}
            <div className="voice-sheet-actions">
              <Button className="voice-sheet-yes" autoFocus data-testid="voice-guide-yes" onClick={onYes}>
                {tone.guideYes}
              </Button>
              <Button variant="secondary" data-testid="voice-guide-no" onClick={onNo}>
                {tone.guideNo}
              </Button>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
