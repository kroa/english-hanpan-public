import { motion, useReducedMotion, type MotionProps } from 'framer-motion';
import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import type { StickerDef } from '../data/stickerSchema';
import type { GradeBand } from '../lib/grade';
import { STICKER_REWARD_SHOWN, STICKER_STAGGER_MS as STAGGER, stickerRewardDoneMs } from '../lib/reward';
import { Button } from './Button';
import { ConfettiBurst } from './ConfettiBurst';
import { Icon } from './Icon';
import { Mascot } from './Mascot';
import { StickerArt } from './StickerArt';
import './StickerReward.css';

interface StickerRewardProps {
  band: GradeBand;
  /** Newly earned stickers, in catalog order (already saved: closing early never takes them back). */
  stickers: readonly StickerDef[];
  /** "사운드" hook: the "sticker" sound, once. */
  onSound: () => void;
  onBook: () => void;
  onClose: () => void;
}

type Bezier = [number, number, number, number];
const SPRING: Bezier = [0.34, 1.56, 0.64, 1];
const OUT: Bezier = [0.22, 1, 0.36, 1];

/** Timeline (sticker-screens.md 2-2), ms from the overlay opening. */
const STICKER_AT = 100;
const SOUND_AT = 260;
const MASCOT_AT = 300;
const NAME_AT = 700;
const CHEER_AT = 900;
const BUTTONS_AT = 1100;
function summaryText(band: GradeBand, count: number): string {
  if (band === '1-2') return `스티커 ${String(count)}개!`;
  if (band === '3-4') return `새 스티커 ${String(count)}개를 받았어요!`;
  return `새 스티커 ${String(count)}개`;
}

/**
 * New-sticker overlay on the result screen (T16b, sticker-screens.md 2절). Sticker pops in with a spring, light ring,
 * confetti, mascot hop and one sound; buttons come at 1100ms and stay. A tap during the show jumps to the end;
 * after it, a tap on the dark area, "계속하기" or Esc closes. Reduced motion: a fade into the final state.
 */
export function StickerReward({ band, stickers, onSound, onBook, onClose }: StickerRewardProps) {
  const reduceMotion = useReducedMotion() ?? false;
  const [skipped, setSkipped] = useState(reduceMotion);
  const [timedDone, setTimedDone] = useState(false);
  const [burst, setBurst] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const done = skipped || timedDone;
  const count = stickers.length;
  const shown = stickers.slice(0, STICKER_REWARD_SHOWN);
  const more = count - shown.length;
  const single = count === 1 ? stickers[0] : undefined;
  const calm = band === '5-6';
  const extra = (shown.length - 1) * STAGGER;

  // One sound at 260ms, even for several stickers; the cleanup keeps StrictMode from playing it twice.
  useEffect(() => {
    const sound = window.setTimeout(onSound, SOUND_AT);
    return () => {
      window.clearTimeout(sound);
    };
    // once per opening
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (skipped) return undefined;
    const confetti = window.setTimeout(() => {
      setBurst(true);
    }, SOUND_AT);
    const end = window.setTimeout(() => {
      setTimedDone(true);
    }, stickerRewardDoneMs(count));
    return () => {
      window.clearTimeout(confetti);
      window.clearTimeout(end);
    };
  }, [skipped, count]);

  // Focus starts on the main button (it fades in at 1100ms but is there from the start); again after a skip remounts it.
  useLayoutEffect(() => {
    boxRef.current?.querySelector<HTMLButtonElement>('.sticker-reward-book')?.focus({ preventScroll: true });
  }, [skipped]);

  // Esc closes; Tab stays inside the overlay.
  useLayoutEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key !== 'Tab') return;
      const buttons = [...(boxRef.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])];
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
  }, [onClose]);

  const onOverlayClick = (e: MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    if (!done) {
      setSkipped(true);
      return;
    }
    const target = e.target as Element;
    if (!target.closest('.sticker-reward-stage, .sticker-reward-text, .sticker-reward-actions')) onClose();
  };

  /** Motion from `from` to rest at `delayMs`; nothing to animate once skipped. */
  const at = (delayMs: number, from: Record<string, number>, ease: Bezier = OUT, duration = 0.28): MotionProps =>
    skipped
      ? { initial: false }
      : { initial: { opacity: 0, ...from }, animate: { opacity: 1, x: 0, y: 0, scale: 1, rotate: 0 }, transition: { duration, delay: delayMs / 1000, ease } };

  const popAt = (i: number): MotionProps => {
    const last = i === shown.length - 1 && shown.length > 1;
    if (skipped) return { initial: false };
    return {
      initial: { opacity: 0, scale: calm ? 0.9 : 0.2, rotate: calm ? 0 : -25 },
      animate: { opacity: 1, scale: calm ? 1 : [0.2, last ? 1.2 : 1.15, 1], rotate: 0 },
      transition: { duration: (last ? 620 : 520) / 1000, delay: (STICKER_AT + i * STAGGER) / 1000, ease: calm ? OUT : SPRING },
    };
  };

  const names = stickers.map((s) => s.name).join(', ');
  const pickedDef = picked ? stickers.find((s) => s.id === picked) : undefined;

  return (
    <motion.div
      className="sticker-reward"
      role="dialog"
      aria-modal="true"
      aria-label="새 스티커"
      data-testid="sticker-reward"
      data-phase={done ? 'done' : 'running'}
      data-count={count}
      data-skipped={skipped}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: { duration: reduceMotion ? 0.15 : 0.2, ease: OUT } }}
      exit={{ opacity: 0, transition: { duration: 0.2, ease: OUT } }}
      onClick={onOverlayClick}
    >
      <div ref={boxRef} className="sticker-reward-box" data-size={count === 1 ? 'one' : count === 2 ? 'two' : 'many'} key={skipped ? 'end' : 'show'}>
        <div className="sticker-reward-stage">
          <motion.span className="sticker-reward-glow-wrap" aria-hidden="true" {...at(STICKER_AT, { scale: 0.6 }, OUT, 0.4)}>
            <span className={`sticker-reward-glow${calm || reduceMotion ? '' : ' sticker-reward-glow--spin'}`} />
          </motion.span>
          <ul className="sticker-reward-row" aria-hidden="true">
            {shown.map((s, i) => (
              <motion.li key={s.id} className="sticker-reward-item" data-testid="sticker-reward-item" data-id={s.id} {...popAt(i)}>
                {count > 1 && done ? (
                  <motion.button
                    type="button"
                    className="sticker-reward-pick"
                    tabIndex={-1}
                    animate={{ scale: picked === s.id ? 1.1 : 1 }}
                    transition={{ duration: 0.28, ease: SPRING }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setPicked(s.id);
                    }}
                  >
                    <span className={reduceMotion ? undefined : 'sticker-reward-breathe'}>
                      <StickerArt def={s} band={band} owned tint="kind" />
                    </span>
                  </motion.button>
                ) : (
                  <span className={done && !reduceMotion ? 'sticker-reward-pick sticker-reward-breathe' : 'sticker-reward-pick'}>
                    <StickerArt def={s} band={band} owned tint="kind" />
                  </span>
                )}
              </motion.li>
            ))}
            {more > 0 ? (
              <li className="sticker-reward-more" data-testid="sticker-reward-more">
                +{more}
              </li>
            ) : null}
          </ul>
          <motion.span
            className="sticker-reward-mascot"
            aria-hidden="true"
            {...(skipped
              ? { initial: false }
              : { initial: { y: 0 }, animate: { y: [0, calm ? -8 : -18, 0] }, transition: { duration: 0.28 * 2, delay: MASCOT_AT / 1000, ease: SPRING } })}
          >
            <Mascot expression="happy" size={count > 1 ? 72 : 96} />
          </motion.span>
          {burst && !skipped ? (
            <div className="sticker-reward-confetti" data-testid="sticker-confetti">
              <ConfettiBurst count={calm ? 12 : 24} max={24} radius={170} palette={['blush', 'sky', 'butter']} />
            </div>
          ) : null}
        </div>

        <div className="sticker-reward-text">
          <motion.p className="sticker-reward-name" data-testid="sticker-reward-name" {...at(NAME_AT + extra, { y: 12 })}>
            {single ? single.name : summaryText(band, count)}
          </motion.p>
          {single && band !== '1-2' ? (
            <motion.p className="sticker-reward-cheer" data-testid="sticker-reward-cheer" {...at(CHEER_AT, {}, OUT, 0.2)}>
              {single.cheer[band]}
            </motion.p>
          ) : null}
        </div>
        {!single && pickedDef ? (
          <p className="sticker-reward-picked" data-testid="sticker-reward-picked" aria-live="polite">
            {pickedDef.name}
          </p>
        ) : null}

        <div className="sticker-reward-actions" data-band={band}>
          <motion.span className="sticker-reward-action" {...at(BUTTONS_AT + extra, { scale: 0.9 }, SPRING)}>
            <Button
              className="sticker-reward-book"
              data-testid="sticker-reward-book"
              aria-label={band === '1-2' ? '도감에서 보기' : undefined}
              onClick={(e) => {
                e.stopPropagation();
                onBook();
              }}
            >
              {band === '1-2' ? <Icon name="sticker" size={28} /> : '도감에서 보기'}
            </Button>
          </motion.span>
          <motion.span className="sticker-reward-action" {...at(BUTTONS_AT + extra + 80, { scale: 0.9 }, SPRING)}>
            <Button
              variant="secondary"
              className="sticker-reward-close"
              data-testid="sticker-reward-close"
              aria-label={band === '1-2' ? '계속하기' : undefined}
              onClick={(e) => {
                e.stopPropagation();
                onClose();
              }}
            >
              {band === '1-2' ? <Icon name="arrow" size={24} /> : '계속하기'}
            </Button>
          </motion.span>
        </div>
      </div>
      <p className="sr-only" aria-live="polite">
        {`새 스티커 ${String(count)}개: ${names}`}
      </p>
    </motion.div>
  );
}
