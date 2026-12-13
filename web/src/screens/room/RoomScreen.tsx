import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { DecorArt } from '../../components/DecorArt';
import { Icon } from '../../components/Icon';
import { IconButton } from '../../components/IconButton';
import type { DecorDef } from '../../data/decorSchema';
import { DECOR_CATALOG } from '../../data/decorSource';
import { useRoute } from '../../hooks/useRoute';
import { CompanionSays } from '../../companion/CompanionSays';
import { loadCompanionItems } from '../../data/companion/companionSource';
import { PAL_SLOTS, palOutfitKey } from '../../data/companion/companionSchema';
import { grantCompanionGifts } from '../../lib/companion/gifts';
import { companionExpression, kstHour } from '../../lib/companion/expression';
import { roomTrigger } from '../../lib/companion/lines';
import { VISIT_MARKER, companionPlan, markVisit, visitDue } from '../../lib/companion/unlock';
import { kstDay } from '../../lib/time';
import { CompanionPanel } from './CompanionPanel';
import { ownsDecor } from '../../lib/decor';
import { outfitIds, resolveOutfit } from '../../lib/decorEdit';
import { ROOM_TONE } from '../../lib/decorTone';
import { gradeToBand } from '../../lib/grade';
import type { Progress } from '../../lib/learning';
import { zoneOf } from '../../lib/roomGrid';
import { CLOSET_ROUTE, HOME_ROUTE } from '../../lib/route';
import { useSound } from '../../sound/soundContext';
import { useAppStore } from '../dataContext';
import { useProfile } from '../profileContext';
import { ResetConfirmSheet } from './ResetConfirmSheet';
import { RoomEditBar } from './RoomEditBar';
import { CompanionVisit } from './CompanionVisit';
import { RoomCompanion } from './RoomCompanion';
import { RoomItemSheet } from './RoomItemSheet';
import { RoomStage } from './RoomStage';
import { cellKey, useRoomEditor } from './useRoomEditor';
import './RoomScreen.css';

const HAPPY_MS = 600;

/** /room (내 방 1안, docs/design/decorate-v2-room-grid.md): 5-column free grid + edit bar + bottom dock sheet. */
export default function RoomScreen() {
  const { profile } = useProfile();
  const store = useAppStore();
  const { navigate } = useRoute();
  const { play } = useSound();
  const reduceMotion = useReducedMotion() ?? false;
  const sheetTitle = useId();
  const profileId = profile?.id ?? '';
  const [loadedProgress] = useState<Progress>(() => store.loadProgress(profileId));
  const [progress, setProgress] = useState<Progress>(() => {
    const band = profile?.ageBand ?? 'elem-3';
    return grantCompanionGifts(loadedProgress, band, new Date(), loadCompanionItems(band));
  });
  const [happy, setHappy] = useState(false);
  const [lastBg, setLastBg] = useState<DecorDef | null>(null);
  const companionBand = profile?.ageBand ?? 'elem-3';
  const plan = companionPlan(companionBand, progress.stars, progress.items);
  const [visiting, setVisiting] = useState(() => plan.needsFirstVisit || visitDue(plan, progress.items, new Date()));
  const [firstVisit] = useState(plan.needsFirstVisit);
  const sheetRef = useRef<HTMLDivElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const prevBgRef = useRef<DecorDef | null>(null);

  // Companion gifts are a state check (idempotent): the ones whose level is reached are written once, when the room opens.
  useEffect(() => {
    if (progress !== loadedProgress) store.saveProgress(profileId, progress);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
    return () => {
      window.clearTimeout(timer.current);
    };
  }, []);

  const band = profile ? gradeToBand(profile.grade) : '3-4';

  const saveProgress = (next: Progress) => {
    store.saveProgress(profileId, next);
    setProgress(next);
  };

  const cheer = () => {
    setHappy(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      setHappy(false);
    }, HAPPY_MS);
  };

  const editor = useRoomEditor({
    progress,
    isGrade12: band === '1-2',
    onSaveProgress: saveProgress,
    onSound: () => {
      play('tap');
    },
    onCheer: cheer,
  });

  useEffect(() => {
    if (prevBgRef.current && editor.resolved.bg && prevBgRef.current.id !== editor.resolved.bg.id) {
      setLastBg(prevBgRef.current);
    }
    prevBgRef.current = editor.resolved.bg;
  }, [editor.resolved.bg]);

  const finishVisit = () => {
    setVisiting(false);
    saveProgress(markVisit(progress, companionBand, new Date()));
  };

  const { closeCompat, cancelSelection } = editor;

  useEffect(() => {
    if (editor.compatTarget === null) return undefined;
    sheetRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeCompat();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [editor.compatTarget, closeCompat]);

  useEffect(() => {
    if (editor.mode !== 'edit' || editor.selected === null || editor.resetOpen) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') cancelSelection();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [editor.mode, editor.selected, editor.resetOpen, cancelSelection]);

  const ownedRoomItems = useMemo(
    () =>
      DECOR_CATALOG.filter(
        (d) => (d.kind === 'bg' || zoneOf(d.kind) !== null) && ownsDecor(progress, d),
      ),
    [progress],
  );

  const placedIds = useMemo(() => new Set(Object.keys(editor.grid.cells)), [editor.grid.cells]);

  if (!profile) return null;
  const tone = ROOM_TONE[band];
  const wear = outfitIds(resolveOutfit(progress, DECOR_CATALOG));
  const now = new Date();
  // Levels 5..9 have no fixed spot: the dog stays in the room on the day it visited (ADR 0023 1절).
  const visitedToday = plan.visible && plan.level >= 5 && progress.items?.[VISIT_MARKER] === kstDay(now);
  const spot = plan.spot !== 'none' ? plan.spot : visitedToday && !visiting ? 'beside' : 'none';
  const expression = companionExpression({ plan: { ...plan, spot }, scene: happy ? 'placed' : 'idle', hour: kstHour(now) });
  const palWear = Object.fromEntries(
    PAL_SLOTS.flatMap((slot) => {
      const id = progress.outfit?.[palOutfitKey(slot)];
      const def = loadCompanionItems(companionBand).find((d) => d.id === id);
      return def ? [[slot, def.emoji]] : [];
    }),
  );
  const lineTrigger = roomTrigger(spot, plan.level, expression === 'sleepy');

  const compatItems =
    editor.compatTarget === null
      ? []
      : editor.compatTarget.kind === 'bg'
        ? DECOR_CATALOG.filter((d) => d.kind === 'bg' && ownsDecor(progress, d))
        : DECOR_CATALOG.filter((d) => {
            const target = editor.compatTarget;
            if (target === null || target.kind !== 'cell') return false;
            return zoneOf(d.kind) === target.cell.zone && ownsDecor(progress, d);
          });

  const compatOccupant =
    editor.compatTarget === null
      ? null
      : editor.compatTarget.kind === 'bg'
        ? editor.resolved.bg
        : (editor.occupantByKey.get(cellKey(editor.compatTarget.cell)) ?? null);

  const canRemoveSelected =
    editor.selected !== null && Object.hasOwn(editor.grid.cells, editor.selected.def.id);

  return (
    <main className="room" data-testid="room" data-band={band} data-mode={editor.mode}>
      <header className="room-bar">
        <IconButton
          icon="back"
          aria-label="홈으로"
          data-testid="room-back"
          onClick={() => {
            navigate(HOME_ROUTE);
          }}
        />
        <h1 className="room-title">{tone.title}</h1>
        <span className="room-bar-end" aria-hidden="true" />
      </header>

      <div className="room-stage">
        <RoomStage
          bg={editor.resolved.bg}
          lastBg={lastBg}
          wear={wear}
          happy={happy}
          occupantByKey={editor.occupantByKey}
          candidates={editor.candidates}
          selectedId={editor.selected?.def.id ?? null}
          isEditMode={editor.mode === 'edit'}
          onTapCell={editor.tapCell}
          companion={
            <RoomCompanion
              band={companionBand}
              spot={spot}
              expression={expression}
              wear={palWear}
            />
          }
        />
        <CompanionVisit band={companionBand} open={visiting} onDone={finishVisit} firstVisit={firstVisit} />
        {editor.mode === 'view' && lineTrigger !== null ? (
          <CompanionSays className="room-companion-says" trigger={lineTrigger} seed={Number(kstDay(now).slice(-2))} />
        ) : null}
        {editor.mode === 'view' ? <CompanionPanel band={companionBand} progress={progress} onChange={saveProgress} /> : null}

        {editor.mode === 'view' && tone.hint !== null ? <p className="room-hint">{tone.hint}</p> : null}

        <p className="room-live" data-testid="room-live" aria-live="polite" role="status">
          {editor.liveMessage}
        </p>
      </div>

      <RoomEditBar
        mode={editor.mode}
        canUndo={editor.canUndo}
        canRemove={canRemoveSelected}
        bgLabel={tone.bgButton}
        closetLabel={tone.closetButton}
        onEnterEdit={editor.enterEdit}
        onExitEdit={editor.exitEdit}
        onUndo={editor.handleUndo}
        onOpenReset={editor.openReset}
        onRemoveSelected={editor.removeSelected}
        onOpenBg={editor.openBgCompat}
        onOpenCloset={() => {
          play('tap');
          navigate(CLOSET_ROUTE);
        }}
      />

      {editor.mode === 'edit' ? (
        <RoomItemSheet
          band={band}
          ownedItems={ownedRoomItems}
          placedIds={placedIds}
          activeBgId={editor.resolved.bg?.id ?? null}
          selectedId={editor.selected?.def.id ?? null}
          fresh={editor.fresh}
          coachVisible={editor.coachVisible}
          onSelect={editor.selectFromSheet}
          onDismissCoach={editor.dismissCoach}
        />
      ) : null}

      <ResetConfirmSheet open={editor.resetOpen} onCancel={editor.closeReset} onConfirm={editor.confirmReset} />

      {createPortal(
        <AnimatePresence>
          {editor.compatTarget !== null ? (
            <motion.div
              className="room-scrim"
              data-testid="room-sheet-scrim"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: { duration: 0.2 } }}
              exit={{ opacity: 0, transition: { duration: 0.2 } }}
              onClick={(e) => {
                if (e.target === e.currentTarget) editor.closeCompat();
              }}
            >
              <motion.div
                ref={sheetRef}
                className="room-sheet"
                role="dialog"
                aria-modal="true"
                aria-labelledby={sheetTitle}
                tabIndex={-1}
                data-testid="room-sheet"
                data-kind={editor.compatTarget.kind === 'bg' ? 'bg' : editor.compatTarget.cell.zone}
                initial={reduceMotion ? { opacity: 0 } : { y: '100%' }}
                animate={reduceMotion ? { opacity: 1 } : { y: 0, transition: { duration: 0.28, ease: [0.22, 1, 0.36, 1] } }}
                exit={reduceMotion ? { opacity: 0 } : { y: '100%', transition: { duration: 0.2, ease: 'easeIn' } }}
              >
                <span className="room-grip" aria-hidden="true" />
                <h2 id={sheetTitle} className="room-sheet-title">
                  {editor.compatTarget.kind === 'bg'
                    ? tone.kindLabel.bg
                    : `${editor.compatTarget.cell.zone === 'wall' ? '벽' : '바닥'} ${String(editor.compatTarget.cell.row + 1)}줄 ${String(editor.compatTarget.cell.col + 1)}번째 칸`}
                </h2>
                <ul className="room-choices" data-testid="room-choices">
                  {compatItems.length === 0 ? <li className="room-none">아직 없어요</li> : null}
                  {compatItems.map((def, i) => (
                    <motion.li
                      key={def.id}
                      className="room-choice-wrap"
                      {...(reduceMotion
                        ? {}
                        : { initial: { opacity: 0, y: 8 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.22, delay: i * 0.04, ease: 'easeOut' } })}
                    >
                      <button
                        type="button"
                        className="room-choice"
                        data-testid="room-choice"
                        data-id={def.id}
                        data-new={editor.fresh.has(def.id)}
                        aria-pressed={compatOccupant?.id === def.id}
                        aria-label={`${def.name}${editor.fresh.has(def.id) ? ', 새로 받음' : ''}`}
                        onClick={() => {
                          editor.chooseCompat(def);
                        }}
                      >
                        <DecorArt def={def} className="room-choice-art" />
                        {band !== '1-2' ? (
                          <span className="room-choice-name" aria-hidden="true">
                            {def.name}
                          </span>
                        ) : null}
                        {editor.fresh.has(def.id) ? <span className="room-dot" aria-hidden="true" /> : null}
                        {def.source.by === 'season' ? (
                          <span className="room-choice-season" data-testid="season-badge" aria-hidden="true">
                            <Icon name="snowflake" size={16} />
                          </span>
                        ) : null}
                      </button>
                    </motion.li>
                  ))}
                </ul>
                <div className="room-sheet-actions">
                  {editor.compatTarget.kind === 'cell' && compatOccupant ? (
                    <button type="button" className="room-btn room-btn-remove" data-testid="room-remove" onClick={editor.removeCompat}>
                      {tone.remove}
                    </button>
                  ) : null}
                  <button type="button" className="room-btn" data-testid="room-close" onClick={editor.closeCompat}>
                    {tone.close}
                  </button>
                </div>
              </motion.div>
            </motion.div>
          ) : null}
        </AnimatePresence>,
        document.body,
      )}
    </main>
  );
}
