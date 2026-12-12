import { motion, useReducedMotion } from 'framer-motion';
import { useEffect, useRef } from 'react';
import { isWearSlot, type DecorDef } from '../data/decorSchema';
import { ITEM_CARD_TONE } from '../lib/decorTone';
import type { GradeBand } from '../lib/grade';
import { Button } from './Button';
import { ConfettiBurst } from './ConfettiBurst';
import { DecorArt } from './DecorArt';
import { Mascot, type MascotWear } from './Mascot';
import './NewItemCard.css';

interface NewItemCardProps {
  band: GradeBand;
  /** New items of this round in catalog order (already saved: closing never takes them back). */
  items: readonly DecorDef[];
  onSound: () => void;
  /** "입어보기": the caller puts the wear items on and opens the closet. */
  onWear: () => void;
  /** "방에 놓기": the caller places them and opens the room. */
  onPlace: () => void;
  onClose: () => void;
}

type Bezier = [number, number, number, number];
const SPRING: Bezier = [0.34, 1.56, 0.64, 1];
const OUT: Bezier = [0.22, 1, 0.36, 1];
const SHOWN = 6;

/**
 * New decor items found this round, shown together in one card (docs/design/decorate.md, ADR 0014 3절). Mongle wears the
 * first new wear item right away; "입어보기" / "방에 놓기" lead to the closet / room, "나중에" just closes (everything is
 * saved, the new-item dots stay). Waits for a tap, so it adds no running time to the result screen.
 */
export function NewItemCard({ band, items, onSound, onWear, onPlace, onClose }: NewItemCardProps) {
  const reduceMotion = useReducedMotion() ?? false;
  const tone = ITEM_CARD_TONE[band];
  const calm = band === '5-6';
  const wearItems = items.filter((d) => isWearSlot(d.kind));
  const roomItems = items.filter((d) => !isWearSlot(d.kind));
  const preview: MascotWear = Object.fromEntries(
    wearItems.filter((d, i, all) => all.findIndex((x) => x.kind === d.kind) === i).map((d) => [d.kind, d.id]),
  );
  const shown = items.slice(0, SHOWN);
  const more = items.length - shown.length;
  const boxRef = useRef<HTMLDivElement>(null);
  const soundRef = useRef(onSound);
  const closeRef = useRef(onClose);
  useEffect(() => {
    soundRef.current = onSound;
    closeRef.current = onClose;
  }, [onSound, onClose]);

  useEffect(() => {
    const id = window.setTimeout(() => {
      soundRef.current();
    }, 240);
    boxRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(id);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  const names = items.map((d) => d.name).join(', ');
  const pop = (i: number) =>
    reduceMotion
      ? { initial: false as const }
      : { initial: { opacity: 0, scale: 0.4 }, animate: { opacity: 1, scale: 1 }, transition: { duration: 0.3, delay: 0.12 + i * 0.07, ease: SPRING } };

  return (
    <motion.div
      className="item-card-scrim"
      data-testid="item-card"
      data-count={items.length}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: { duration: reduceMotion ? 0.15 : 0.2, ease: OUT } }}
      exit={{ opacity: 0, transition: { duration: 0.2, ease: OUT } }}
    >
      <motion.div
        ref={boxRef}
        className="item-card"
        role="dialog"
        aria-modal="true"
        aria-label={`${tone.title(items.length)} ${names}`}
        tabIndex={-1}
        {...(reduceMotion ? {} : { initial: { scale: 0.8, y: 24 }, animate: { scale: 1, y: 0 }, transition: { duration: 0.36, ease: SPRING } })}
      >
        <div className="item-card-stage">
          <motion.span
            className="item-card-mascot"
            aria-hidden="true"
            {...(reduceMotion ? {} : { initial: { y: 0 }, animate: { y: [0, calm ? -8 : -16, 0] }, transition: { duration: 0.56, delay: 0.3, ease: SPRING } })}
          >
            <Mascot expression="happy" size={120} wear={preview} />
          </motion.span>
          {reduceMotion ? null : (
            <div className="item-card-confetti" aria-hidden="true">
              <ConfettiBurst count={calm ? 10 : 20} max={24} radius={150} palette={['blush', 'sky', 'butter']} />
            </div>
          )}
        </div>
        <h2 className="item-card-title" data-testid="item-card-title">
          {tone.title(items.length)}
        </h2>
        <ul className="item-card-row" aria-hidden="true">
          {shown.map((d, i) => (
            <motion.li key={d.id} className="item-card-item" data-testid="item-card-item" data-id={d.id} {...pop(i)}>
              <DecorArt def={d} className="item-card-art" fit />
            </motion.li>
          ))}
          {more > 0 ? <li className="item-card-more">+{more}</li> : null}
        </ul>
        {band !== '1-2' ? (
          <p className="item-card-names" data-testid="item-card-names">
            {names}
          </p>
        ) : null}
        <div className="item-card-actions">
          {wearItems.length > 0 ? (
            <Button className="item-card-primary" data-testid="item-card-wear" onClick={onWear}>
              {tone.wear}
            </Button>
          ) : null}
          {roomItems.length > 0 ? (
            <Button variant={wearItems.length > 0 ? 'secondary' : 'primary'} data-testid="item-card-place" onClick={onPlace}>
              {tone.place}
            </Button>
          ) : null}
          <Button variant="secondary" data-testid="item-card-later" onClick={onClose}>
            {tone.later}
          </Button>
        </div>
      </motion.div>
    </motion.div>
  );
}
