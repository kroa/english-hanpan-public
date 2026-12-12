import { motion, useReducedMotion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { DecorArt } from '../../components/DecorArt';
import { Icon } from '../../components/Icon';
import { IconButton } from '../../components/IconButton';
import { Mascot, type MascotWear } from '../../components/Mascot';
import { NextGiftLine } from '../../components/NextGiftLine';
import { isWearSlot, WEAR_SLOTS, type DecorDef, type WearSlot } from '../../data/decorSchema';
import { DECOR_CATALOG } from '../../data/decorSource';
import { useRoute } from '../../hooks/useRoute';
import { nextStarGift, ownsDecor } from '../../lib/decor';
import { clearOutfit, markItemsSeen, outfitIds, resolveOutfit, toggleWear } from '../../lib/decorEdit';
import { DECOR_TONE, ROOM_TONE, wearSummary } from '../../lib/decorTone';
import { gradeToBand } from '../../lib/grade';
import type { Progress } from '../../lib/learning';
import { HOME_ROUTE, ROOM_ROUTE } from '../../lib/route';
import { useSound } from '../../sound/soundContext';
import { useAppStore } from '../dataContext';
import { useProfile } from '../profileContext';
import './ClosetScreen.css';

const WEARABLE: Readonly<Record<WearSlot, readonly DecorDef[]>> = {
  head: DECOR_CATALOG.filter((d) => d.kind === 'head'),
  face: DECOR_CATALOG.filter((d) => d.kind === 'face'),
  neck: DECOR_CATALOG.filter((d) => d.kind === 'neck'),
  hand: DECOR_CATALOG.filter((d) => d.kind === 'hand'),
};

/** New (unseen) item ids of one slot. */
const unseenIn = (progress: Progress, slot: WearSlot): string[] =>
  WEARABLE[slot].filter((d) => progress.unseenItems?.includes(d.id) === true).map((d) => d.id);

/** The slot of the newest unseen wear item, else the head tab (docs/adr/0014 6절). */
function firstSlot(progress: Progress): WearSlot {
  const newest = [...(progress.unseenItems ?? [])].reverse().map((id) => DECOR_CATALOG.find((d) => d.id === id)).find((d) => d !== undefined && isWearSlot(d.kind));
  return newest !== undefined && isWearSlot(newest.kind) ? newest.kind : 'head';
}

const HAPPY_MS = 700;

/** /closet (몽글 옷장, docs/design/decorate.md 2절 3안): a big Mongle on top, a bottom sheet with slot tabs and a row of items. */
export default function ClosetScreen() {
  const { profile } = useProfile();
  const store = useAppStore();
  const { navigate } = useRoute();
  const { play } = useSound();
  const reduceMotion = useReducedMotion() ?? false;
  const profileId = profile?.id ?? '';
  const [start] = useState(() => {
    const loaded = store.loadProgress(profileId);
    const slot = firstSlot(loaded);
    const ids = unseenIn(loaded, slot);
    return { slot, ids, progress: markItemsSeen(loaded, ids), changed: ids.length > 0 };
  });
  const [progress, setProgress] = useState(start.progress);
  const [slot, setSlot] = useState<WearSlot>(start.slot);
  /** Items that were new when their tab opened: they keep the dot while the tab stays open. */
  const [fresh, setFresh] = useState<ReadonlySet<string>>(() => new Set(start.ids));
  const [hint, setHint] = useState<string | null>(null);
  const [happy, setHappy] = useState(false);
  const [bounce, setBounce] = useState(0);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    window.scrollTo(0, 0);
    if (start.changed) store.saveProgress(profileId, start.progress);
    return () => {
      window.clearTimeout(timer.current);
    };
  }, [start, store, profileId]);

  if (!profile) return null;
  const band = gradeToBand(profile.grade);
  const tone = DECOR_TONE[band];
  const outfit = resolveOutfit(progress, DECOR_CATALOG);
  const wear: MascotWear = outfitIds(outfit);
  const worn = WEAR_SLOTS.flatMap((s) => (outfit[s] ? [outfit[s].name] : []));
  const gift = nextStarGift(progress, band, DECOR_CATALOG);
  const ownedCount = DECOR_CATALOG.filter((d) => d.source.by !== 'default' && ownsDecor(progress, d)).length;
  const total = DECOR_CATALOG.length - 1;

  const save = (next: Progress) => {
    store.saveProgress(profileId, next);
    setProgress(next);
  };
  const cheer = () => {
    setBounce((n) => n + 1);
    setHappy(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      setHappy(false);
    }, HAPPY_MS);
  };
  const openSlot = (next: WearSlot) => {
    play('tap');
    setSlot(next);
    setHint(null);
    const ids = unseenIn(progress, next);
    if (ids.length > 0) {
      setFresh(new Set(ids));
      save(markItemsSeen(progress, ids));
    } else {
      setFresh(new Set());
    }
  };
  const pick = (def: DecorDef) => {
    if (!ownsDecor(progress, def)) {
      setHint(def.hint[band]);
      return;
    }
    play('tap');
    setHint(null);
    const wearing = outfit[slot]?.id === def.id;
    save({ ...progress, outfit: toggleWear(progress.outfit, def) });
    if (!wearing) cheer();
  };
  const takeOffAll = () => {
    play('tap');
    save({ ...progress, outfit: clearOutfit() });
  };

  return (
    <main className="closet" data-testid="closet" data-band={band}>
      <header className="closet-bar">
        <IconButton
          icon="back"
          aria-label="홈으로"
          data-testid="closet-back"
          onClick={() => {
            navigate(HOME_ROUTE);
          }}
        />
        <h1 className="closet-title">{tone.title}</h1>
        {band === '1-2' ? (
          <span className="closet-bar-end" aria-hidden="true" />
        ) : (
          <span className="closet-count" data-testid="closet-count" aria-label={`아이템 ${String(total)}개 중 ${String(ownedCount)}개`}>
            {ownedCount} / {total}
          </span>
        )}
      </header>

      <div className="closet-stage">
        <motion.div
          key={bounce}
          className="closet-mascot"
          data-testid="closet-mascot"
          role="img"
          aria-label={wearSummary(worn)}
          {...(reduceMotion || bounce === 0 ? {} : { initial: { y: 0 }, animate: { y: [0, -8, 0] }, transition: { duration: 0.32, ease: 'easeOut' } })}
        >
          <Mascot expression={happy ? 'happy' : 'default'} size="min(62vw, 300px)" wear={wear} />
        </motion.div>
      </div>

      <section className="closet-sheet" aria-label="입을 것 고르기">
        <span className="closet-grip" aria-hidden="true" />
        <div className="closet-tabs" role="tablist" aria-label="입는 곳">
          {WEAR_SLOTS.map((s) => {
            const dot = progress.unseenItems !== undefined && unseenIn(progress, s).length > 0;
            return (
              <button
                key={s}
                type="button"
                role="tab"
                className="closet-tab"
                aria-selected={slot === s}
                data-testid={`closet-tab-${s}`}
                data-new={dot}
                onClick={() => {
                  openSlot(s);
                }}
              >
                {tone.slotLabel[s]}
                {dot ? <span className="closet-tab-dot" aria-hidden="true" /> : null}
                {dot ? <span className="sr-only">, 새 아이템 있음</span> : null}
              </button>
            );
          })}
        </div>

        <p className="closet-hint closet-hint--tap">{tone.tapHint ?? ''}</p>

        <ul className="closet-grid" data-testid="closet-grid" data-slot={slot} key={slot}>
          {WEARABLE[slot].map((def, i) => {
            const has = ownsDecor(progress, def);
            const on = outfit[slot]?.id === def.id;
            return (
              <motion.li
                key={def.id}
                className="closet-cell"
                {...(reduceMotion ? {} : { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.22, delay: i * 0.04, ease: 'easeOut' } })}
              >
                <button
                  type="button"
                  className="closet-tile"
                  data-testid="closet-tile"
                  data-id={def.id}
                  data-owned={has}
                  data-worn={on}
                  data-new={fresh.has(def.id)}
                  {...(has ? { 'aria-pressed': on } : {})}
                  aria-label={has ? `${def.name}${fresh.has(def.id) ? ', 새로 받음' : ''}` : `아직 없어요. ${def.hint[band]}`}
                  onClick={() => {
                    pick(def);
                  }}
                >
                  {has ? <DecorArt def={def} className="closet-art" /> : <span className="closet-locked" aria-hidden="true">?</span>}
                  {has && band !== '1-2' ? (
                    <span className="closet-name" aria-hidden="true">
                      {def.name}
                    </span>
                  ) : null}
                  {on ? (
                    <span className="closet-check" aria-hidden="true">
                      <Icon name="check" size={16} />
                    </span>
                  ) : null}
                  {fresh.has(def.id) ? <span className="closet-dot" data-testid="closet-new-dot" aria-hidden="true" /> : null}
                  {def.source.by === 'season' ? (
                    <span className="closet-season" data-testid="season-badge" aria-hidden="true">
                      <Icon name="snowflake" size={16} />
                    </span>
                  ) : null}
                </button>
              </motion.li>
            );
          })}
        </ul>

        <p className="closet-hint closet-hint--note" role="status" data-testid="closet-note">
          {hint ?? ''}
        </p>

        <NextGiftLine gift={gift} stars={progress.stars} band={band} />

        <div className="closet-actions">
          <button type="button" className="closet-clear" data-testid="closet-clear" disabled={worn.length === 0} onClick={takeOffAll}>
            {tone.clearAll}
          </button>
          <button
            type="button"
            className="closet-clear"
            data-testid="closet-to-room"
            onClick={() => {
              play('tap');
              navigate(ROOM_ROUTE);
            }}
          >
            <Icon name="room" size={24} />
            {ROOM_TONE[band].title}
          </button>
        </div>
      </section>
    </main>
  );
}
