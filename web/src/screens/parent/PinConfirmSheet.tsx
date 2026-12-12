import { motion, useReducedMotion } from 'framer-motion';
import { useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../../components/Button';
import { SETUP_SHAKE_TIMING, SETUP_SHAKE_X } from '../../lib/motion';
import { PIN_LENGTH } from '../../lib/parentPin';
import { useModal } from '../home/useModal';
import { PinPad } from './PinPad';
import { usePinEntry } from './usePinEntry';
import './ParentGateSheet.css';

const SPRING: [number, number, number, number] = [0.34, 1.56, 0.64, 1];

interface PinConfirmSheetProps {
  /** What is about to happen, one short line ("학년을 바꾸려면"). */
  reason: string;
  /** The password matched. */
  onConfirmed: () => void;
  /** "그만두기", the scrim and Esc: nothing happens. */
  onCancel: () => void;
}

/**
 * Asks for the password once more before an important action (명세 3-3: grade, password, record erase). It shares the
 * wrong-answer count and the 30-second lock with the gate, so it cannot be used to guess around the lock.
 */
export function PinConfirmSheet({ reason, onConfirmed, onCancel }: PinConfirmSheetProps) {
  const titleId = useId();
  const sheetRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion() ?? false;
  const entry = usePinEntry(() => {
    onConfirmed();
  });
  const { gate, locked, busy, missed, tries } = entry;
  useModal(sheetRef, onCancel);
  const message = locked
    ? `${String(entry.secondsLeft)}초 뒤에 다시 해 볼 수 있어요`
    : missed
      ? '다시 해 볼까요?'
      : `${reason} 비밀번호 4자리를 한 번 더 눌러 주세요`;

  return createPortal(
    <motion.div
      className="gate-scrim"
      data-testid="pin-confirm-scrim"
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
        data-testid="pin-confirm"
        data-locked={locked}
        initial={reduce ? { opacity: 0 } : { y: '100%' }}
        animate={reduce ? { opacity: 1 } : { y: 0, transition: { duration: 0.32, ease: SPRING } }}
      >
        <span className="gate-grip" aria-hidden="true" />
        <h2 id={titleId} className="gate-title">
          비밀번호 확인
        </h2>
        <motion.div
          key={tries}
          className="gate-body"
          initial={false}
          animate={missed && !reduce ? { x: SETUP_SHAKE_X } : { x: 0 }}
          transition={SETUP_SHAKE_TIMING}
        >
          <p className="gate-message" data-testid="confirm-message" role="status">
            {message}
          </p>
          <PinPad value={gate.input} disabled={locked || busy} onDigit={entry.type} onErase={entry.erase} onEnter={() => void entry.submit()} />
          <Button
            data-testid="confirm-submit"
            disabled={locked || busy || gate.input.length < PIN_LENGTH}
            onClick={() => {
              void entry.submit();
            }}
          >
            확인
          </Button>
        </motion.div>
        <Button variant="text" className="gate-close" data-testid="confirm-cancel" onClick={onCancel}>
          그만두기
        </Button>
      </motion.div>
    </motion.div>,
    document.body,
  );
}
