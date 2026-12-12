import { motion } from 'framer-motion';
import { useEffect, useRef } from 'react';
import { Icon } from '../../components/Icon';
import { StickerArt } from '../../components/StickerArt';
import type { StickerDef } from '../../data/stickerSchema';
import type { GradeBand } from '../../lib/grade';
import { OWNED_AGAIN_COPY, OWNED_AGAIN_SR_SUFFIX } from '../../lib/rewardCopy';
import './OwnedStickerLine.css';

interface OwnedStickerLineProps {
  def: StickerDef;
  band: GradeBand;
  /** Show at once (a tap on the result, or reduced motion). */
  instant: boolean;
  /** Delay after the score pill, seconds. */
  delay?: number;
  /** One sticker sound when the line appears (1~2학년 always, others too: a short one). */
  onShow: () => void;
  /** Open the sticker book at this sticker; only on a tap. */
  onOpen: () => void;
}

type Bezier = [number, number, number, number];
const SPRING: Bezier = [0.34, 1.56, 0.64, 1];

/**
 * "이미 모은 스티커" line (result-reward.md 2절): the whole line is one 56px+ button to the sticker book. It never
 * moves on its own: it only goes to the book when pressed. Not rendered when a new sticker came (decided by the caller).
 */
export function OwnedStickerLine({ def, band, instant, delay = 1.2, onShow, onOpen }: OwnedStickerLineProps) {
  const copy = OWNED_AGAIN_COPY[band];
  const shown = useRef(onShow);
  useEffect(() => {
    shown.current = onShow;
  }, [onShow]);
  useEffect(() => {
    const id = window.setTimeout(
      () => {
        shown.current();
      },
      instant ? 0 : delay * 1000,
    );
    return () => {
      window.clearTimeout(id);
    };
  }, [delay, instant]);

  return (
    <motion.button
      type="button"
      className="owned-line"
      data-testid="owned-sticker-line"
      data-sticker={def.id}
      data-band={band}
      onClick={(e) => {
        e.stopPropagation();
        onOpen();
      }}
      // `animate` stays even when a tap makes it instant, so the line never gets stuck at its start (opacity 0).
      initial={instant ? false : { opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={instant ? { duration: 0 } : { duration: 0.28, delay, ease: SPRING }}
      whileTap={{ scale: 0.97 }}
    >
      <span className="owned-line-art">
        <StickerArt def={def} band={band} owned />
        {band !== '5-6' ? (
          <motion.span
            className="owned-line-check"
            aria-hidden="true"
            initial={instant ? false : { scale: 0 }}
            animate={{ scale: 1 }}
            transition={instant ? { duration: 0 } : { duration: 0.2, delay: delay + 0.28, ease: SPRING }}
          >
            <Icon name="check" size={16} />
          </motion.span>
        ) : null}
      </span>
      <span className="owned-line-text">
        <span className="owned-line-title">{copy.title}</span>
        {copy.showName ? <span className="owned-line-sub">{def.name}</span> : copy.sub ? <span className="owned-line-sub">{copy.sub}</span> : null}
      </span>
      <span className="sr-only">{OWNED_AGAIN_SR_SUFFIX}</span>
      <span className="owned-line-go" aria-hidden="true">
        <Icon name="chevron-down" size={24} />
      </span>
    </motion.button>
  );
}
