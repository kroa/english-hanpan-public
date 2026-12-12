import { motion, useReducedMotion } from 'framer-motion';
import { useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../../components/Button';
import { SETUP_SHAKE_TIMING, SETUP_SHAKE_X } from '../../lib/motion';
import { PIN_LENGTH, createPinRecord, formatWait, resetState } from '../../lib/parentPin';
import { kstDay } from '../../lib/time';
import { useModal } from '../home/useModal';
import { PinPad } from './PinPad';
import { PinSetup } from './PinSetup';
import { useParentGate } from './parentGateState';
import { GATE_NOTICE } from './gateCopy';
import { usePinEntry } from './usePinEntry';
import './ParentGateSheet.css';

const SPRING: [number, number, number, number] = [0.34, 1.56, 0.64, 1];

interface ParentGateSheetProps {
  /** "닫기", the scrim and Esc: back to home. */
  onClose: () => void;
}

/** "부모님 확인" (명세 3절): 4-digit password pad, or the password setup when there is none yet / a reset is ready. */
export function ParentGateSheet({ onClose }: ParentGateSheetProps) {
  const titleId = useId();
  const sheetRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion() ?? false;
  const { pass } = useParentGate();
  const [setupBusy, setSetupBusy] = useState(false);
  const [setupError, setSetupError] = useState<string | null>(null);
  const entry = usePinEntry((at, api) => {
    // A reset that was waiting is cancelled by remembering the password (명세 3-4 3번).
    const cancelled = api.data.resetAt !== undefined;
    if (api.data.pin) api.save({ pin: api.data.pin });
    pass(at, cancelled);
  });
  const { crypto, data, gate, locked, busy, missed, tries } = entry;
  useModal(sheetRef, onClose);

  const reset = resetState(data.resetAt, entry.now);
  const mode = !crypto ? 'unsupported' : !data.pin ? 'create' : reset.kind === 'ready' ? 'recreate' : 'enter';

  const create = async (pin: string) => {
    if (!crypto || setupBusy) return;
    setSetupBusy(true);
    setSetupError(null);
    try {
      const record = await createPinRecord(pin, kstDay(new Date()), crypto);
      // A new password drops the old reset request and lock; learning records are untouched (명세 3-4 4번).
      entry.save({ pin: record });
      pass(Date.now());
    } catch {
      setSetupError('비밀번호를 만들지 못했어요. 다시 해 볼까요?');
    }
    setSetupBusy(false);
  };

  const askReset = () => {
    const at = Date.now();
    entry.setNow(at);
    if (data.resetAt !== undefined) return;
    entry.save({ ...data, resetAt: at });
  };

  const title = mode === 'create' ? '비밀번호를 만들어 주세요' : mode === 'recreate' ? '새 비밀번호를 만들어 주세요' : '부모님 확인';
  const message = locked
    ? `${String(entry.secondsLeft)}초 뒤에 다시 해 볼 수 있어요`
    : missed
      ? '다시 해 볼까요?'
      : '비밀번호 4자리를 눌러 주세요';
  const resetNote =
    reset.kind === 'waiting' ? `재설정을 접수했어요. 새 비밀번호는 ${formatWait(reset.msLeft)} 뒤부터 만들 수 있어요.` : '';

  return createPortal(
    <motion.div
      className="gate-scrim"
      data-testid="parent-gate-scrim"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: { duration: reduce ? 0.001 : 0.2 } }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        ref={sheetRef}
        className="gate-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        data-testid="parent-gate"
        data-mode={mode}
        data-locked={locked}
        initial={reduce ? { opacity: 0 } : { y: '100%' }}
        animate={reduce ? { opacity: 1 } : { y: 0, transition: { duration: 0.32, ease: SPRING } }}
      >
        <span className="gate-grip" aria-hidden="true" />
        <h2 id={titleId} className="gate-title">
          {title}
        </h2>
        {mode === 'unsupported' ? (
          <p className="gate-note" data-testid="gate-unsupported">
            이 브라우저에서는 부모님 코너를 열 수 없어요. 주소가 https로 시작하는 최신 브라우저에서 열어 주세요.
          </p>
        ) : mode === 'enter' ? (
          <motion.div
            key={tries}
            className="gate-body"
            initial={false}
            animate={missed && !reduce ? { x: SETUP_SHAKE_X } : { x: 0 }}
            transition={SETUP_SHAKE_TIMING}
          >
            <p className="gate-message" data-testid="gate-message" role="status">
              {message}
            </p>
            <PinPad value={gate.input} disabled={locked || busy} onDigit={entry.type} onErase={entry.erase} onEnter={() => void entry.submit()} />
            <Button
              data-testid="gate-submit"
              disabled={locked || busy || gate.input.length < PIN_LENGTH}
              onClick={() => {
                void entry.submit();
              }}
            >
              확인
            </Button>
            <Button variant="text" className="gate-forgot" data-testid="gate-forgot" onClick={askReset}>
              비밀번호를 잊었어요
            </Button>
            {resetNote ? (
              <p className="gate-note" data-testid="gate-reset-note" role="status">
                {resetNote}
              </p>
            ) : null}
          </motion.div>
        ) : (
          <PinSetup busy={setupBusy} error={setupError} onDone={(pin) => void create(pin)} />
        )}
        {mode !== 'unsupported' ? (
          <p className="gate-note" data-testid="gate-notice">
            {GATE_NOTICE}
          </p>
        ) : null}
        <Button variant="text" className="gate-close" data-testid="gate-close" onClick={onClose}>
          닫기
        </Button>
      </motion.div>
    </motion.div>,
    document.body,
  );
}
