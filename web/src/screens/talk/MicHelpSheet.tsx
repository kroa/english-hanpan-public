import { AnimatePresence, motion } from 'framer-motion';
import { useId, useLayoutEffect } from 'react';
import { Button } from '../../components/Button';
import { Icon } from '../../components/Icon';
import { MIC_HELP_CLOSE, MIC_HELP_STEPS_BY_PLATFORM, MIC_HELP_TITLE, micHelpPlatform } from '../../lib/voiceTone';
import './VoiceGuideSheet.css';

interface MicHelpSheetProps {
  open: boolean;
  reduceMotion: boolean;
  onClose: () => void;
}

/** 마이크 켜는 방법: a short parent-facing sheet after the microphone could not be used. Same for every grade; steps follow the device. */
export function MicHelpSheet({ open, reduceMotion, onClose }: MicHelpSheetProps) {
  const titleId = useId();
  const steps = MIC_HELP_STEPS_BY_PLATFORM[micHelpPlatform(navigator.userAgent, (navigator as { userAgentData?: { platform?: string; mobile?: boolean } }).userAgentData, navigator.maxTouchPoints)];
  useLayoutEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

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
            className="voice-sheet voice-sheet--help"
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            data-testid="mic-help"
            initial={reduceMotion ? { opacity: 0 } : { y: '100%' }}
            animate={
              reduceMotion
                ? { opacity: 1, transition: { duration: 0.16 } }
                : { y: 0, transition: { duration: 0.28, ease: [0.34, 1.56, 0.64, 1] } }
            }
            exit={reduceMotion ? { opacity: 0, transition: { duration: 0.16 } } : { y: '100%', transition: { duration: 0.16, ease: [0.22, 1, 0.36, 1] } }}
          >
            <span className="voice-sheet-icon">
              <Icon name="mic" size={32} />
            </span>
            <h2 id={titleId} className="voice-sheet-title">
              {MIC_HELP_TITLE}
            </h2>
            <ol className="voice-sheet-steps">
              {steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            <div className="voice-sheet-actions">
              <Button className="voice-sheet-yes" autoFocus data-testid="mic-help-close" onClick={onClose}>
                {MIC_HELP_CLOSE}
              </Button>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
