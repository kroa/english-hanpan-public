import { motion, useReducedMotion } from 'framer-motion';
import { useState } from 'react';
import { Button } from '../../components/Button';
import { SETUP_SHAKE_TIMING, SETUP_SHAKE_X } from '../../lib/motion';
import { PIN_LENGTH, isEasyPin } from '../../lib/parentPin';
import { PinPad } from './PinPad';
import './PinSetup.css';

interface PinSetupProps {
  /** The two entries matched: the 4 digits (the caller hashes them and drops them at once). */
  onDone: (pin: string) => void;
  /** Saving or hashing is under way. */
  busy?: boolean;
  /** Something went wrong after the entries matched (e.g. storage). */
  error?: string | null;
}

/** "비밀번호를 만들어 주세요": 4 digits typed twice (명세 3-2). Easy numbers get a hint but are never blocked. */
export function PinSetup({ onDone, busy = false, error = null }: PinSetupProps) {
  const reduce = useReducedMotion() ?? false;
  const [first, setFirst] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [mismatch, setMismatch] = useState(0);
  const confirming = first !== null;
  const ready = input.length === PIN_LENGTH;

  const next = () => {
    if (!ready || busy) return;
    if (first === null) {
      setFirst(input);
      setInput('');
      return;
    }
    if (first === input) {
      onDone(input);
      return;
    }
    setMismatch((n) => n + 1);
    setFirst(null);
    setInput('');
  };

  const message = error ?? (mismatch > 0 && !confirming ? '다시 입력해 주세요' : confirming ? '한 번 더 눌러 주세요' : '4자리 숫자를 정해 주세요');
  const easy = !confirming && ready && isEasyPin(input);

  return (
    <motion.div
      key={mismatch}
      className="pinsetup"
      data-testid="pin-setup"
      data-stage={confirming ? 'confirm' : 'first'}
      initial={false}
      animate={mismatch > 0 && !reduce ? { x: SETUP_SHAKE_X } : { x: 0 }}
      transition={SETUP_SHAKE_TIMING}
    >
      <p className="pinsetup-message" data-testid="pin-setup-message" role="status">
        {message}
      </p>
      <PinPad
        value={input}
        disabled={busy}
        onDigit={(d) => {
          setInput((v) => (v.length < PIN_LENGTH ? v + d : v));
        }}
        onErase={() => {
          setInput((v) => v.slice(0, -1));
        }}
        onEnter={next}
      />
      <p className="pinsetup-hint" aria-live="polite">
        {easy ? '쉬운 번호예요. 다른 번호가 더 안전해요. 그대로 써도 괜찮아요.' : ' '}
      </p>
      <Button data-testid="pin-setup-next" disabled={!ready || busy} onClick={next}>
        확인
      </Button>
      <p className="pinsetup-note">앱 데이터를 지우면 비밀번호도 새로 정해야 해요.</p>
    </motion.div>
  );
}
