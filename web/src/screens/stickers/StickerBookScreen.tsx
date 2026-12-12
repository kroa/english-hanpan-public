import { gradeToBand } from '../../lib/grade';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../../components/Icon';
import { IconButton } from '../../components/IconButton';
import { Mascot } from '../../components/Mascot';
import { StickerArt } from '../../components/StickerArt';
import { STICKER_CATALOG } from '../../data/stickerSource';
import { WIDE_LANDSCAPE, useMediaQuery } from '../../hooks/useMediaQuery';
import { useRoute } from '../../hooks/useRoute';
import { HOME_ROUTE } from '../../lib/route';
import { emptySlotsNote } from '../../lib/gradeCopy';
import { emptyGradeSlots, markSeen, ownedStickers, unseenStickerIds, visibleStickers } from '../../lib/stickers';
import { useAppStore } from '../dataContext';
import { useProfile } from '../profileContext';
import { TREASURE_TAB } from '../../lib/rewardCopy';
import { StickerDetail } from './StickerDetail';
import { consumeBookFocus } from './stickerFlag';
import { stickerDayLabel } from './stickerText';
import './StickerBookScreen.css';

type Bezier = [number, number, number, number];
const SPRING: Bezier = [0.34, 1.56, 0.64, 1];
const OUT: Bezier = [0.22, 1, 0.36, 1];
/** Cells pop in 40ms apart (12 cells within 480ms, sticker-screens.md 3-4). */
const CELL_STAGGER_S = 0.04;
/** New cells get one extra bump this long after the screen opens. */
const NEW_BUMP_S = 0.8;

/** The first id the book should bring into view, or '' (used to pick the starting tab). */
function consumeBookFocusSet(ids: readonly string[]): string {
  return ids[0] ?? '';
}

/** /stickers (T16c, sticker-screens.md 3절): every basic sticker in a fixed grid, earned in colour, the rest as silhouettes. */
export default function StickerBookScreen() {
  const { profile } = useProfile();
  const store = useAppStore();
  const { navigate } = useRoute();
  const reduceMotion = useReducedMotion() ?? false;
  const wide = useMediaQuery(WIDE_LANDSCAPE);
  const profileId = profile?.id ?? '';
  const [progress, setProgress] = useState(() => store.loadProgress(profileId));
  const [openId, setOpenId] = useState<string | null>(null);
  const [focusIds] = useState(() => consumeBookFocus(profileId));
  // "도감에서 보기" from a box opens the treasure tab (result-reward.md 6절).
  const [tab, setTab] = useState<'basic' | 'treasure'>(() =>
    STICKER_CATALOG.some((d) => d.set === 'treasure' && d.id === consumeBookFocusSet(focusIds)) ? 'treasure' : 'basic',
  );
  const gridRef = useRef<HTMLUListElement>(null);
  const lastCell = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  // From "도감에서 보기": bring the cell just earned into view once the cells have landed (only when it is off screen).
  useEffect(() => {
    const first = focusIds[0];
    if (first === undefined) return undefined;
    const id = window.setTimeout(
      () => {
        const cell = gridRef.current?.querySelector<HTMLElement>(`[data-id="${first}"]`);
        if (!cell) return;
        const r = cell.getBoundingClientRect();
        if (r.top >= 0 && r.bottom <= window.innerHeight) return;
        cell.scrollIntoView({ block: 'center', behavior: reduceMotion ? 'auto' : 'smooth' });
      },
      reduceMotion ? 0 : 900,
    );
    return () => {
      window.clearTimeout(id);
    };
  }, [focusIds, reduceMotion]);

  if (!profile) return null;
  const band = gradeToBand(profile.grade);
  // Earned stickers always show; empty slots only for this grade's packs (grade-screens.md 5절).
  const everySlot = ownedStickers(progress, STICKER_CATALOG, tab);
  const list = tab === 'basic' ? visibleStickers(everySlot, profile.grade) : everySlot;
  const emptyNote = band === '1-2' || tab !== 'basic' ? null : emptySlotsNote(profile.grade, emptyGradeSlots(everySlot, profile.grade));
  const unseen = new Set(unseenStickerIds(progress, STICKER_CATALOG));
  const owned = list.filter((s) => s.day !== null).length;
  const total = list.length;
  const complete = owned === total && total > 0;
  const open = openId === null ? undefined : list.find((s) => s.def.id === openId);

  const openCell = (id: string, button: HTMLButtonElement) => {
    lastCell.current = button;
    setOpenId(id);
    // The "새" dot goes once the child has looked at this sticker (saved on this device only).
    if (unseen.has(id)) {
      const next = markSeen(progress, [id]);
      store.saveProgress(profileId, next);
      setProgress(next);
    }
  };
  const close = () => {
    setOpenId(null);
    window.setTimeout(() => {
      lastCell.current?.focus({ preventScroll: true });
    }, 0);
  };

  const progressRow = (
    <div
      className="book-progress"
      data-testid="sticker-progress"
      data-owned={owned}
      data-total={total}
      role="img"
      aria-label={`스티커 ${String(total)}개 중 ${String(owned)}개 모음`}
    >
      <span className="book-progress-icon" aria-hidden="true">
        <Icon name="sticker" />
      </span>
      <span className="book-progress-count" aria-hidden="true">
        {owned} / {total}
      </span>
      <span className="book-progress-track" aria-hidden="true">
        <motion.span
          className="book-progress-fill"
          initial={reduceMotion ? false : { scaleX: 0 }}
          animate={{ scaleX: total === 0 ? 0 : owned / total }}
          transition={{ duration: 0.48, ease: OUT }}
        />
      </span>
      {complete && band === '5-6' ? (
        <span className="book-progress-trophy" aria-hidden="true">
          <Icon name="trophy" />
        </span>
      ) : null}
    </div>
  );

  return (
    <main className="book" data-testid="sticker-book" data-band={band} data-tab={tab}>
      <header className="book-bar">
        <IconButton
          icon="back"
          aria-label="홈으로"
          data-testid="book-back"
          onClick={() => {
            navigate(HOME_ROUTE);
          }}
        />
        <h1 className="book-title">스티커 도감</h1>
        {wide ? progressRow : null}
        <span className="book-bar-spacer" aria-hidden="true" />
      </header>

      {wide ? null : (
        <div className="book-progress-wrap">
          {progressRow}
          {complete && band !== '5-6' ? (
            <motion.span
              className="book-complete"
              data-testid="book-complete"
              initial={reduceMotion ? false : { y: 0 }}
              animate={reduceMotion ? {} : { y: [0, -12, 0] }}
              transition={{ duration: 0.5, delay: 0.5, ease: SPRING }}
            >
              <Mascot expression="happy" size={64} />
              {band === '3-4' ? <span className="book-complete-text">다 모았어요!</span> : null}
            </motion.span>
          ) : null}
        </div>
      )}

      <div className="book-tabs" role="tablist" aria-label="스티커 종류">
        {(['basic', 'treasure'] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            className="book-tab"
            data-testid={`book-tab-${t}`}
            aria-selected={tab === t}
            onClick={() => {
              setTab(t);
              setOpenId(null);
            }}
          >
            {t === 'basic' ? '기본' : TREASURE_TAB}
          </button>
        ))}
      </div>

      {emptyNote ? (
        <p className="book-empty-note" data-testid="book-empty-note">
          {emptyNote}
        </p>
      ) : null}

      <ul className="book-grid" ref={gridRef} data-testid="sticker-grid">
        {list.map(({ def, day }, i) => {
          const has = day !== null;
          const isNew = has && unseen.has(def.id);
          return (
            <motion.li
              key={def.id}
              className="book-cell-wrap"
              {...(reduceMotion
                ? {}
                : {
                    initial: { opacity: 0, scale: 0.8 },
                    animate: { opacity: 1, scale: 1 },
                    transition: { duration: 0.28, delay: i * CELL_STAGGER_S, ease: SPRING },
                  })}
            >
              <button
                type="button"
                className="book-cell"
                data-testid="sticker-cell"
                data-id={def.id}
                data-owned={has}
                data-new={isNew}
                onClick={(e) => {
                  openCell(def.id, e.currentTarget);
                }}
              >
                <motion.span
                  className="book-cell-art"
                  {...(isNew && !reduceMotion
                    ? { initial: { scale: 1 }, animate: { scale: [1, 1.15, 1] }, transition: { duration: 0.28, delay: NEW_BUMP_S, ease: SPRING } }
                    : {})}
                >
                  <span className={isNew && !reduceMotion ? 'book-cell-breathe' : undefined}>
                    <StickerArt def={def} band={band} owned={has} />
                  </span>
                  {isNew ? (
                    <span className="book-dot" data-testid="sticker-new-dot" aria-hidden="true">
                      {reduceMotion ? null : (
                        <motion.span
                          className="book-dot-sparkle"
                          initial={{ opacity: 0, y: 0 }}
                          animate={{ opacity: [0, 1, 0], y: [0, -10] }}
                          transition={{ duration: 0.5, delay: NEW_BUMP_S, ease: OUT }}
                        >
                          <Icon name="sparkle" size={24} />
                        </motion.span>
                      )}
                    </span>
                  ) : null}
                </motion.span>
                {/* The visible words are the button's name (no aria-label: axe label-content-name-mismatch). */}
                <span className="book-cell-text">
                  {has ? (
                    <>
                      <span className="book-cell-name">
                        {def.name}
                        <span className="sr-only"> 스티커</span>
                      </span>
                      {band !== '1-2' ? <span className="book-cell-day">{stickerDayLabel(day)}</span> : null}
                      {isNew ? <span className="sr-only">, 새로 받음</span> : null}
                    </>
                  ) : band === '1-2' ? (
                    <>
                      <span className="book-cell-hint" aria-hidden="true">
                        {def.hint['1-2']}
                      </span>
                      <span className="sr-only">{`${def.hint['3-4']}, 받기 전`}</span>
                    </>
                  ) : (
                    <>
                      <span className="book-cell-hint">{def.hint[band]}</span>
                      <span className="sr-only">, 받기 전</span>
                    </>
                  )}
                </span>
              </button>
            </motion.li>
          );
        })}
      </ul>

      <AnimatePresence>
        {open ? <StickerDetail key={open.def.id} def={open.def} band={band} day={open.day} side={wide} onClose={close} /> : null}
      </AnimatePresence>
    </main>
  );
}
