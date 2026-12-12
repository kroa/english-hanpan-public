import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useEffect, useId, useRef, useState } from 'react';
import { Button } from '../../components/Button';
import { ConfettiBurst } from '../../components/ConfettiBurst';
import { Mascot } from '../../components/Mascot';
import { NewItemCard } from '../../components/NewItemCard';
import { StickerArt } from '../../components/StickerArt';
import { TreasureBox } from '../../components/TreasureBox';
import type { DecorDef } from '../../data/decorSchema';
import type { GradeBand } from '../../lib/grade';
import { BOX_OPEN_MS } from '../../lib/reward';
import { BOX_BUTTONS, TREASURE_TAG, boxArrivalCopy, boxLabel, boxWaitState, boxOpenedCopy, boxPraiseCopy } from '../../lib/rewardCopy';
import type { BoxContent, BoxKind } from '../../lib/treasure';
import { useSound } from '../../sound/soundContext';
import './BoxDialog.css';

/** What opening one box gave (already saved by the caller). `content` null = nothing left: a Mongle praise. */
export interface BoxOpening {
  readonly content: BoxContent | null;
  /** Treasure stickers owned after this box, and how many exist ("보물 스티커 5/12"). */
  readonly owned: number;
  readonly total: number;
}

interface BoxDialogProps {
  band: GradeBand;
  /** Boxes to open in this dialog (1..3). */
  count: number;
  /** Kinds in opening order, when known (result screen); the home shelf does not know them. */
  kinds?: readonly BoxKind[];
  /** Opens the next box: the caller changes and saves the record, the dialog only shows the result. */
  onOpen: () => BoxOpening;
  /** Leave with the rest still on the shelf ("나중에", Esc, or after the last box). */
  onClose: () => void;
  /** "도감에서 보기" for the sticker just given. */
  onBook: (id: string) => void;
  /** "입어보기" when the box gives a wear item (NewItemCard). */
  onWear?: ((items: readonly DecorDef[]) => void) | undefined;
  /** "방에 놓기" when the box gives a room item (NewItemCard). */
  onPlace?: ((items: readonly DecorDef[]) => void) | undefined;
  /** Nothing is left to give: no box, only the Mongle praise card. */
  praiseOnly?: boolean;
}

type Phase = 'arrive' | 'opening' | 'opened';
type Bezier = [number, number, number, number];
const SPRING: Bezier = [0.34, 1.56, 0.64, 1];
const OUT: Bezier = [0.22, 1, 0.36, 1];
const REDUCED_OPEN_MS = 300;

/**
 * Box arrival and opening (result-reward.md 3~5절): "열기" 64px, "나중에" 56px, 1.3s opening that a tap skips.
 * Everything is already saved before this opens, so leaving early never loses a box. No odds, prices or locks anywhere.
 */
export function BoxDialog({ band, count, kinds, onOpen, onClose, onBook, onWear, onPlace, praiseOnly = false }: BoxDialogProps) {
  const reduceMotion = useReducedMotion() ?? false;
  const { play } = useSound();
  const titleId = useId();
  const [remaining, setRemaining] = useState(count);
  const [phase, setPhase] = useState<Phase>(praiseOnly ? 'opened' : 'arrive');
  const [opening, setOpening] = useState<BoxOpening | null>(praiseOnly ? { content: null, owned: 0, total: 0 } : null);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  const index = count - remaining;
  const copy = boxArrivalCopy(band, remaining);
  const itemContent = phase === 'opened' && opening?.content?.kind === 'item' ? opening.content.def : null;

  useEffect(() => {
    if (itemContent) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [itemContent]);

  useEffect(() => {
    if (phase !== 'opening') return undefined;
    const id = window.setTimeout(
      () => {
        setPhase('opened');
      },
      reduceMotion ? REDUCED_OPEN_MS : BOX_OPEN_MS,
    );
    return () => {
      window.clearTimeout(id);
    };
  }, [phase, reduceMotion]);

  // The reveal sound, once per opened box (the cleanup keeps StrictMode from doubling it).
  // Item reveals delegate sound to NewItemCard so it does not double-play.
  useEffect(() => {
    if (phase !== 'opened' || opening?.content?.kind === 'item') return undefined;
    const id = window.setTimeout(() => {
      play(opening?.content?.kind === 'sticker' ? 'celebrate' : 'correct');
    }, 0);
    return () => {
      window.clearTimeout(id);
    };
  }, [phase, opening, play]);

  const open = () => {
    setOpening(onOpen());
    setPhase('opening');
  };
  const next = () => {
    if (remaining <= 1) {
      onClose();
      return;
    }
    setRemaining(remaining - 1);
    setOpening(null);
    setPhase('arrive');
  };

  if (itemContent) {
    return (
      <NewItemCard
        band={band}
        items={[itemContent]}
        onSound={() => {
          play('sticker');
        }}
        onWear={() => {
          onWear?.([itemContent]);
        }}
        onPlace={() => {
          onPlace?.([itemContent]);
        }}
        onClose={next}
      />
    );
  }

  const sticker = opening?.content?.kind === 'sticker' ? opening.content.def : null;
  const opened = opening ? boxOpenedCopy(band, sticker?.name ?? '', opening.owned, opening.total) : null;
  const praise = boxPraiseCopy(band);
  const showStack = phase === 'arrive' && remaining >= 2;
  const labelFront = kinds && count === 2 && remaining === 2 ? boxLabel(band, kinds[0] ?? 'active') : null;
  const labelBack = kinds && count === 2 && remaining === 2 ? boxLabel(band, kinds[1] ?? 'finish') : null;
  const ink = band === '5-6' ? 96 : 128;

  return (
    <motion.div
      className="box-overlay"
      data-testid="box-dialog"
      data-phase={phase}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16 }}
      onClick={(e) => {
        if (e.target === e.currentTarget && phase === 'arrive') onClose();
      }}
    >
      <motion.div
        className="box-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-band={band}
        initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.94 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: reduceMotion ? 0.12 : 0.32, ease: SPRING }}
        onClick={() => {
          // A tap while the box is shaking jumps to the end.
          if (phase === 'opening') setPhase('opened');
        }}
      >
        <AnimatePresence mode="wait" initial={false}>
          {phase !== 'opened' ? (
            <motion.div
              key={`arrive-${String(remaining)}`}
              className="box-stage"
              exit={{ opacity: 0, transition: { duration: 0.12 } }}
            >
              <motion.span
                className="box-mascot"
                initial={reduceMotion ? false : { y: -40, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ duration: 0.36, ease: SPRING }}
              >
                <Mascot expression={phase === 'opening' ? 'surprised' : 'happy'} size={ink} />
              </motion.span>
              <div className="box-chests" data-stack={showStack}>
                {showStack ? (
                  <span className="box-chest-back">
                    <TreasureBox state={boxWaitState(band)} size={150} tilt={7} />
                  </span>
                ) : null}
                <span className="box-chest-front">
                  <TreasureBox state={phase === 'opening' ? 'shaking' : boxWaitState(band)} size={176} />
                </span>
              </div>
              {labelFront && labelBack ? (
                <p className="box-labels" data-testid="box-labels">
                  <span className="box-label box-label--front">{labelFront}</span>
                  <span className="box-label">{labelBack}</span>
                </p>
              ) : null}
              <h2 id={titleId} className={`box-title${copy.title ? '' : ' sr-only'}`}>
                {copy.title ?? '선물 도착'}
              </h2>
              {copy.sub ? <p className="box-sub">{copy.sub}</p> : null}
              {count > 1 ? (
                <p className="box-dots" aria-hidden="true">
                  {Array.from({ length: count }, (_, i) => (
                    <span key={i} className="box-dot" data-current={i === index} />
                  ))}
                </p>
              ) : null}
              <AnimatePresence>
                {phase === 'arrive' ? (
                  <motion.div
                    key="actions"
                    className="box-actions"
                    exit={{ opacity: 0, transition: { duration: 0.16 } }}
                  >
                    <Button className="box-open-btn" onClick={open} autoFocus data-testid="box-open">
                      {BOX_BUTTONS.open}
                    </Button>
                    <Button variant="text" className="box-later-btn" onClick={onClose} data-testid="box-later">
                      {BOX_BUTTONS.later}
                    </Button>
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </motion.div>
          ) : (
            <motion.div
              key={`opened-${String(index)}`}
              className="box-stage box-stage--opened"
              data-testid="box-opened"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: reduceMotion ? 0.12 : 0.2, ease: OUT }}
            >
              {sticker && opened ? (
                <>
                  <span className="box-tag">{TREASURE_TAG}</span>
                  <motion.span
                    className="box-sticker"
                    data-testid="box-sticker"
                    data-id={sticker.id}
                    initial={reduceMotion ? false : { scale: 0 }}
                    animate={reduceMotion ? {} : { scale: [0, 1.15, 1] }}
                    transition={{ duration: 0.48, ease: SPRING }}
                  >
                    <StickerArt def={sticker} band={band} owned />
                    <span className="box-confetti">
                      <ConfettiBurst count={8} radius={110} palette={['sky', 'butter']} max={8} />
                    </span>
                  </motion.span>
                  <h2 id={titleId} className="box-title">
                    {opened.title}
                    <span className="sr-only">{` ${sticker.name} 스티커`}</span>
                  </h2>
                  {opened.sub ? <p className="box-sub">{opened.sub}</p> : null}
                </>
              ) : (
                <>
                  <Mascot expression="cheer" size={ink} />
                  <h2 id={titleId} className={`box-title${praise ? '' : ' sr-only'}`}>
                    {praise ?? '몽글이 칭찬해요'}
                  </h2>
                </>
              )}
              <div className="box-actions">
                <Button className="box-open-btn" onClick={next} autoFocus data-testid="box-ok">
                  {BOX_BUTTONS.ok}
                </Button>
                {sticker ? (
                  <Button
                    variant="text"
                    className="box-later-btn"
                    data-testid="box-book"
                    onClick={() => {
                      onBook(sticker.id);
                    }}
                  >
                    {BOX_BUTTONS.book}
                  </Button>
                ) : null}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    </motion.div>
  );
}
