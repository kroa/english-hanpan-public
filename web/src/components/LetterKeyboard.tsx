import { motion, useReducedMotion } from 'framer-motion';
import type { ReactNode } from 'react';
import { Icon } from './Icon';
import './LetterKeyboard.css';

export type KeyboardLayout = 'abc' | 'qwerty';

/** Rows of the two layouts (spelling-dictation.md 3-3절, sentence-dictation.md 5절). The erase key ends the last letter row. */
const ABC_ROWS: readonly string[] = ['abcdef', 'ghijkl', 'mnopqr', 'stuvwx', 'yz'];
const QWERTY_ROWS: readonly string[] = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
/** Grade 6 marks (sentence dictation). */
const MARK_KEYS: readonly string[] = ["'", ',', '.', '?', '!'];

/** A tap must not move the focus onto the key: a physical Enter would press that key again instead of checking the word. */
const keepFocus = (e: { preventDefault: () => void }) => {
  e.preventDefault();
};

interface LetterKeyboardProps {
  /** A letter (upper case while `caps` is on), a mark, or ' ' for the space key. */
  onLetter: (letter: string) => void;
  onErase: () => void;
  disabled?: boolean;
  /** `abc`: six columns in alphabet order (phones, keys 56px+). `qwerty`: only where the width fits 10 keys of 56px. */
  layout?: KeyboardLayout;
  /** Sentence dictation: a space key. */
  space?: boolean;
  /** Sentence dictation, grade 6: Shift and the marks `' , . ? !`. */
  marks?: boolean;
  /** Shift is on: the next letter is a capital (the letter keys show capitals). */
  caps?: boolean;
  onShift?: () => void;
  /** Keys that pulse for 2s (grade 6 "거의 다 왔어": 'shift' and the end marks). Changing `pulseKey` replays it. */
  pulse?: readonly string[];
  pulseKey?: number;
}

interface KeyProps {
  className?: string;
  testId: string;
  letter?: string;
  label?: string;
  pressed?: boolean;
  pulsing: boolean;
  pulseKey: number;
  disabled: boolean;
  reduceMotion: boolean;
  onPress: () => void;
  children: ReactNode;
}

function Key({ className = '', testId, letter, label, pressed, pulsing, pulseKey, disabled, reduceMotion, onPress, children }: KeyProps) {
  return (
    <motion.button
      key={pulsing ? `p${String(pulseKey)}` : 'k'}
      type="button"
      className={`letter-key ${className}${pulsing ? ' letter-key--pulse' : ''}`}
      data-testid={testId}
      data-letter={letter}
      data-pulse={pulsing ? 'true' : undefined}
      aria-label={label}
      aria-pressed={pressed}
      disabled={disabled}
      onMouseDown={keepFocus}
      initial={false}
      animate={pulsing && !reduceMotion ? { scale: [1, 1.06, 1, 1.06, 1] } : { scale: 1 }}
      transition={pulsing && !reduceMotion ? { duration: 2, ease: 'easeInOut' } : { type: 'spring', stiffness: 500, damping: 22 }}
      whileTap={reduceMotion || disabled ? {} : { scale: 0.94, y: 2 }}
      onClick={onPress}
    >
      {children}
    </motion.button>
  );
}

/**
 * The on-screen keyboard of the dictation games (ADR 0013 9절, ADR 0018 PR4): drawn buttons, no `<input>`, so the phone's
 * keyboard never opens and nothing is auto-corrected, auto-completed or remembered. Props only. Every key is 56x56px or more.
 */
export function LetterKeyboard({
  onLetter,
  onErase,
  disabled = false,
  layout = 'abc',
  space = false,
  marks = false,
  caps = false,
  onShift,
  pulse = [],
  pulseKey = 0,
}: LetterKeyboardProps) {
  const reduceMotion = useReducedMotion() ?? false;
  const rows = layout === 'qwerty' ? QWERTY_ROWS : ABC_ROWS;
  const common = { disabled, reduceMotion, pulseKey };
  const letterKey = (letter: string) => {
    const shown = caps ? letter.toUpperCase() : letter;
    return (
      <Key
        key={letter}
        testId="letter-key"
        letter={letter}
        pulsing={false}
        {...common}
        onPress={() => {
          onLetter(shown);
        }}
      >
        {shown}
      </Key>
    );
  };
  const eraseKey = (
    <Key key="erase" className="letter-key--erase" testId="erase-key" label="지우기" pulsing={false} {...common} onPress={onErase}>
      <Icon name="backspace" size={28} />
    </Key>
  );
  const spaceKey = (
    <Key
      key="space"
      className="letter-key--space"
      testId="space-key"
      label="띄어쓰기"
      pulsing={false}
      {...common}
      onPress={() => {
        onLetter(' ');
      }}
    >
      <span className="letter-key-space-bar" aria-hidden="true" />
    </Key>
  );
  const shiftKey = (
    <Key
      key="shift"
      className="letter-key--shift"
      testId="shift-key"
      label="대문자"
      pressed={caps}
      pulsing={pulse.includes('shift')}
      {...common}
      onPress={() => {
        onShift?.();
      }}
    >
      <Icon name="shift" size={28} />
    </Key>
  );
  const markKey = (mark: string) => (
    <Key
      key={mark}
      className="letter-key--mark"
      testId="mark-key"
      letter={mark}
      pulsing={pulse.includes(mark)}
      {...common}
      onPress={() => {
        onLetter(mark);
      }}
    >
      {mark}
    </Key>
  );

  const lines: { id: string; keys: ReactNode[] }[] = rows.map((row, r) => {
    const keys: ReactNode[] = Array.from(row).map(letterKey);
    const last = r === rows.length - 1;
    if (layout === 'abc' && last) {
      if (space) keys.push(spaceKey);
      keys.push(eraseKey);
    }
    if (layout === 'qwerty' && last) {
      if (marks) keys.unshift(shiftKey);
      keys.push(eraseKey);
    }
    return { id: row, keys };
  });
  if (layout === 'abc' && marks) lines.push({ id: 'marks', keys: [shiftKey, ...MARK_KEYS.map(markKey)] });
  if (layout === 'qwerty' && marks) {
    lines.push({ id: 'marks', keys: [markKey("'"), markKey(','), spaceKey, markKey('.'), markKey('?'), markKey('!')] });
  } else if (layout === 'qwerty' && space) {
    lines.push({ id: 'space', keys: [spaceKey] });
  }

  return (
    <div
      className="letter-keyboard"
      role="group"
      aria-label="글자 키보드"
      data-testid="letter-keyboard"
      data-layout={layout}
      data-space={space ? 'true' : undefined}
      data-caps={caps ? 'true' : undefined}
    >
      {lines.map((line, r) => (
        <div className="letter-keyboard-row" key={line.id} data-row={r}>
          {line.keys}
        </div>
      ))}
    </div>
  );
}
