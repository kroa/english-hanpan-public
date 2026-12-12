import { motion, useReducedMotion, type PanInfo } from 'framer-motion';
import { useId, useLayoutEffect, useRef } from 'react';
import { Button } from '../../components/Button';
import { IconButton } from '../../components/IconButton';
import { StickerArt } from '../../components/StickerArt';
import type { StickerDef } from '../../data/stickerSchema';
import type { GradeBand } from '../../lib/grade';
import { stickerDayLabel } from './stickerText';

interface StickerDetailProps {
  def: StickerDef;
  band: GradeBand;
  /** KST day it was earned, or null for an empty slot. */
  day: string | null;
  /** Wide landscape: a panel from the right instead of a bottom sheet. */
  side: boolean;
  onClose: () => void;
}

type Bezier = [number, number, number, number];
const SPRING: Bezier = [0.34, 1.56, 0.64, 1];
const OUT: Bezier = [0.22, 1, 0.36, 1];
/** Dragging the sheet this far down (or flicking it) closes it. */
const SWIPE_CLOSE_PX = 80;

/**
 * Big view of one sticker (sticker-screens.md 3-3): bottom sheet in portrait, right panel on wide landscape.
 * Closes on the scrim, a swipe down, the close button or Esc. No sound, no "wrong" feeling for an empty slot.
 */
export function StickerDetail({ def, band, day, side, onClose }: StickerDetailProps) {
  const reduceMotion = useReducedMotion() ?? false;
  const titleId = useId();
  const sheetRef = useRef<HTMLDivElement>(null);
  const owned = day !== null;

  useLayoutEffect(() => {
    sheetRef.current?.querySelector<HTMLButtonElement>('.sticker-detail-close')?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'Tab') {
        // a single button: keep focus inside the sheet
        e.preventDefault();
        sheetRef.current?.querySelector<HTMLButtonElement>('.sticker-detail-close')?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const from = side ? { x: '100%' } : { y: '100%' };
  const rest = side ? { x: 0 } : { y: 0 };
  const onDragEnd = (_e: unknown, info: PanInfo) => {
    if (info.offset.y > SWIPE_CLOSE_PX || info.velocity.y > 600) onClose();
  };

  return (
    <motion.div
      className="sticker-detail-layer"
      data-side={side}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: { duration: 0.2, ease: OUT } }}
      exit={{ opacity: 0, transition: { duration: 0.2, ease: OUT } }}
    >
      <div className="sticker-detail-scrim" data-testid="sticker-detail-scrim" onClick={onClose} />
      <motion.div
        ref={sheetRef}
        className="sticker-detail"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-testid="sticker-detail"
        data-id={def.id}
        data-owned={owned}
        initial={reduceMotion ? { opacity: 0 } : from}
        animate={reduceMotion ? { opacity: 1, transition: { duration: 0.15 } } : { ...rest, transition: { duration: 0.32, ease: SPRING } }}
        exit={reduceMotion ? { opacity: 0, transition: { duration: 0.15 } } : { ...from, transition: { duration: 0.2, ease: OUT } }}
        {...(side || reduceMotion
          ? {}
          : { drag: 'y' as const, dragConstraints: { top: 0, bottom: 0 }, dragElastic: { top: 0, bottom: 0.6 }, onDragEnd })}
      >
        {side ? null : <span className="sticker-detail-handle" aria-hidden="true" />}
        <motion.span
          className="sticker-detail-art"
          {...(owned && !reduceMotion
            ? { initial: { rotate: 0 }, animate: { rotate: [0, -6, 6, 0] }, transition: { duration: 0.52, delay: 0.2, ease: SPRING } }
            : {})}
        >
          <StickerArt def={def} band={band} owned={owned} />
        </motion.span>
        <h2 id={titleId} className="sticker-detail-name">
          {def.name}
        </h2>
        <p className="sticker-detail-condition" data-testid="sticker-detail-condition">
          {owned ? def.cheer[band] : def.hint[band]}
        </p>
        {owned && band !== '1-2' ? (
          <p className="sticker-detail-day" data-testid="sticker-detail-day">
            {stickerDayLabel(day)}에 받았어요
          </p>
        ) : null}
        <div className="sticker-detail-actions">
          {band === '1-2' ? (
            <IconButton icon="back" shape="circle" className="sticker-detail-close" aria-label="닫기" onClick={onClose} />
          ) : (
            <Button variant="secondary" className="sticker-detail-close" onClick={onClose}>
              닫기
            </Button>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
}
