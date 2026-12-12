import { useEffect, useRef } from 'react';
import { Button } from '../../components/Button';
import { PIN_LENGTH } from '../../lib/parentPin';
import './PinPad.css';

interface PinPadProps {
  /** Digits typed so far (shown as dots, never as numbers). */
  value: string;
  disabled?: boolean;
  onDigit: (digit: string) => void;
  onErase: () => void;
  /** Hardware Enter. */
  onEnter?: () => void;
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

/** Four hidden dots and a 3 x 4 number pad (명세 3-3). Physical digit keys, Backspace and Enter work too. */
export function PinPad({ value, disabled = false, onDigit, onErase, onEnter }: PinPadProps) {
  const handlers = useRef({ onDigit, onErase, onEnter, disabled });
  useEffect(() => {
    handlers.current = { onDigit, onErase, onEnter, disabled };
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const h = handlers.current;
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        if (!h.disabled) h.onDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        if (!h.disabled) h.onErase();
      } else if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        h.onEnter?.();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  return (
    <div className="pin">
      <div className="pin-dots" data-testid="pin-dots" role="img" aria-label={`입력한 자리 ${String(value.length)}개, 모두 ${String(PIN_LENGTH)}자리`}>
        {Array.from({ length: PIN_LENGTH }, (_, i) => (
          <span key={i} className="pin-dot" data-filled={i < value.length ? 'true' : 'false'} />
        ))}
      </div>
      <div className="pin-pad" role="group" aria-label="숫자 키패드">
        {KEYS.map((k) => (
          <Button
            key={k}
            variant="secondary"
            className="pin-key"
            disabled={disabled}
            onClick={() => {
              onDigit(k);
            }}
          >
            {k}
          </Button>
        ))}
        <span aria-hidden="true" />
        <Button
          variant="secondary"
          className="pin-key"
          disabled={disabled}
          onClick={() => {
            onDigit('0');
          }}
        >
          0
        </Button>
        <Button variant="secondary" className="pin-key pin-key--small" disabled={disabled} onClick={onErase}>
          지우기
        </Button>
      </div>
    </div>
  );
}
