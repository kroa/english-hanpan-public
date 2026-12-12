import { motion, useReducedMotion } from 'framer-motion';
import { useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../../components/Button';
import { browserPinCrypto, createPinRecord, type PinRecord } from '../../lib/parentPin';
import { kstDay } from '../../lib/time';
import { useModal } from '../home/useModal';
import { PinSetup } from './PinSetup';
import './ParentGateSheet.css';

const SPRING: [number, number, number, number] = [0.34, 1.56, 0.64, 1];

interface PasswordChangeSheetProps {
  /** The new record, already hashed. The caller saves it. */
  onDone: (record: PinRecord) => void;
  onCancel: () => void;
}

/** "새 비밀번호를 만들어 주세요" after the old one was confirmed (명세 3-3: changing the password is an important action). */
export function PasswordChangeSheet({ onDone, onCancel }: PasswordChangeSheetProps) {
  const titleId = useId();
  const sheetRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion() ?? false;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useModal(sheetRef, onCancel);

  const create = async (pin: string) => {
    const crypto = browserPinCrypto();
    if (!crypto || busy) return;
    setBusy(true);
    setError(null);
    try {
      onDone(await createPinRecord(pin, kstDay(new Date()), crypto));
    } catch {
      setError('비밀번호를 만들지 못했어요. 다시 해 볼까요?');
      setBusy(false);
    }
  };

  return createPortal(
    <motion.div
      className="gate-scrim"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: { duration: reduce ? 0.001 : 0.2 } }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <motion.div
        ref={sheetRef}
        className="gate-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        data-testid="password-change"
        initial={reduce ? { opacity: 0 } : { y: '100%' }}
        animate={reduce ? { opacity: 1 } : { y: 0, transition: { duration: 0.32, ease: SPRING } }}
      >
        <span className="gate-grip" aria-hidden="true" />
        <h2 id={titleId} className="gate-title">
          새 비밀번호를 만들어 주세요
        </h2>
        <PinSetup busy={busy} error={error} onDone={(pin) => void create(pin)} />
        <Button variant="text" className="gate-close" data-testid="password-change-cancel" onClick={onCancel}>
          그만두기
        </Button>
      </motion.div>
    </motion.div>,
    document.body,
  );
}
