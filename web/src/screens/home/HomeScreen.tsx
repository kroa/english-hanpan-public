import { DEFAULT_GRADE, gradeToBand, type Grade } from '../../lib/grade';
import { changeGrade, confirmCurrentGrade, needsGradeConfirm } from '../../lib/profile';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { Button } from '../../components/Button';
import { Icon } from '../../components/Icon';
import { IconButton } from '../../components/IconButton';
import { Mascot } from '../../components/Mascot';
import { SeasonGiftLine } from '../../components/SeasonGiftLine';
import { SpeechBubble } from '../../components/SpeechBubble';
import { PackCard } from '../../components/PackCard';
import { StreakPanel } from '../../components/StreakPanel';
import { StarIcon } from '../../components/StarIcon';
import type { PackSummary } from '../../data/schema';
import { STICKER_CATALOG } from '../../data/stickerSource';
import { useRoute } from '../../hooks/useRoute';
import { ACCESS_LIMITS_ENABLED } from '../../lib/access/config';
import { FREE_DAILY_PLAYS, playsLeftToday } from '../../lib/access/dailyPlays';
import { isPackOpen, todayPackId } from '../../lib/access/packs';
import { isTalkAvailable } from '../../lib/access/talkOpen';
import { GAME_TONE, playsLeftLabel } from '../../lib/gameTone';
import { CLOSET_ROUTE, PARENT_ROUTE, ROOM_ROUTE, STICKERS_ROUTE, type GameId } from '../../lib/route';
import { DECOR_CATALOG } from '../../data/decorSource';
import { SEASONS } from '../../data/seasonSource';
import { grantDecor, ownsDecor } from '../../lib/decor';
import { hasUnseenIn, outfitIds, resolveOutfit, wearNewItems } from '../../lib/decorEdit';
import { placeNewItemsInGrid } from '../../lib/roomGrid';
import type { Progress } from '../../lib/learning';
import { hasUnseen } from '../../lib/stickers';
import { kstDay } from '../../lib/time';
import { streakView } from '../../lib/streak';
import { pickHomeTalk } from '../../lib/talk/pick';
import { TALK_TONE, talkEntrySub } from '../../lib/talkTone';
import { RISE_IN, RISE_IN_TIMING, STAGGER_S } from '../../lib/motion';
import { TreasureBox } from '../../components/TreasureBox';
import { pendingBoxes } from '../../lib/treasure';
import { BOX_CHIP, boxWaitState } from '../../lib/rewardCopy';
import { BoxDialog } from '../result/BoxDialog';
import { openOneBox } from '../result/openOneBox';
import { markBookFocus } from '../stickers/stickerFlag';
import { playableGame } from '../../lib/game/gameIds';
import { GAME_FULL_NAMES } from '../../lib/game/gameNames';
import { GameChips } from './GameChips';
import { useSound } from '../../sound/soundContext';
import { useAppStore, usePackSource, useTalkSource } from '../dataContext';
import { useProfile } from '../profileContext';
import { consumeStickersJustEarned } from '../stickers/stickerFlag';
import { consumeAttendanceJustCounted } from './attendanceFlag';
import { CountUp } from './CountUp';
import { GradeChip } from './GradeChip';
import { GradeConfirm } from './GradeConfirm';
import { GradeSheet } from './GradeSheet';
import { ClosetEntry } from './ClosetEntry';
import { InstallButton } from './InstallButton';
import { TalkEntry } from './TalkEntry';
import './HomeScreen.css';

const PANEL_MS = 4000;
const WELCOME_MS = 2400;
/** The grade question comes after the home has landed: the stagger (5 rows) plus 600ms; with reduced motion just 600ms. */
const CONFIRM_DELAY_MS = Math.round((4 * STAGGER_S + RISE_IN_TIMING.duration) * 1000) + 600;
const CONFIRM_DELAY_REDUCED_MS = 600;

/** Profiles that already got today's welcome-back bubble (session memory only: once on the first home visit of the day). */
const welcomed = new Map<string, string>();

/** Last star total the home card showed, so a finished round counts up from the old value. */
const shownStars = new Map<string, number>();

/** Home (T10, first-game-screens.md 1절): star card, "오늘의 한 판", word packs. */
/** Worn item ids for the home mascot (only owned items in the right slot). */
function homeWear(progress: Progress) {
  return outfitIds(resolveOutfit(progress, DECOR_CATALOG));
}

export function HomeScreen() {
  const { unlock } = useSound();
  const { profile, persistProfile, enterProfile } = useProfile();
  const store = useAppStore();
  const resetWaiting = store.loadParent().resetAt !== undefined;
  const packs = usePackSource();
  const talks = useTalkSource();
  const { navigate } = useRoute();
  const reduceMotion = useReducedMotion() ?? false;
  const [lockedPanel, setLockedPanel] = useState<{ packId: string; key: number } | null>(null);
  const [nudges, setNudges] = useState<Record<string, number>>({});
  const [wordCounts, setWordCounts] = useState<Record<string, number>>({});
  const [mascotHappy, setMascotHappy] = useState(0);
  // Grade chip, sheet and the one-time question (grade-screens.md 2~4절).
  const [dialog, setDialog] = useState<'none' | 'confirm' | 'sheet'>('none');
  // The treasure shelf (ADR 0013 3절): unopened boxes are read from the saved record; `shelfOpen` shows the opening dialog.
  const [shelfOpen, setShelfOpen] = useState(false);
  // Boxes the dialog was opened with (the shelf count itself drops while it is open).
  const [shelfCount, setShelfCount] = useState(0);
  const [, setShelfTick] = useState(0);
  // syncDecor (ADR 0014 2절): once on entry, grant star/sticker-set items the record qualifies for (existing profiles, talk stars).
  // syncDecor: the grant is a pure, repeatable calculation done while rendering (so the very first paint already shows the
  // new dot); this effect only saves it. A second run, or React's double effect, finds nothing left to grant.
  const decorId = profile?.id;
  const decorGrade = profile?.grade;
  useEffect(() => {
    if (decorId === undefined || decorGrade === undefined) return;
    const { progress: next, granted } = grantDecor(store.loadProgress(decorId), gradeToBand(decorGrade), DECOR_CATALOG, new Date());
    if (granted.length > 0) store.saveProgress(decorId, next);
  }, [store, decorId, decorGrade]);
  const [asking, setAsking] = useState(() => (profile ? needsGradeConfirm(profile) : false));
  const [pendingGrade, setPendingGrade] = useState<Grade | null>(null);
  const [fadeMascot, setFadeMascot] = useState(false);
  const chipRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const profileId = profile?.id ?? '';
  const starTotal = profile ? store.loadProgress(profile.id).stars : 0;
  const [previousStars] = useState(() => shownStars.get(profileId) ?? starTotal);
  useEffect(() => {
    shownStars.set(profileId, starTotal);
  }, [profileId, starTotal]);

  const grade = profile?.grade ?? DEFAULT_GRADE;
  const band = gradeToBand(grade);
  const list = packs.listPacks();
  const openIds = list.filter((p) => isPackOpen(p.id, grade)).map((p) => p.id);

  // "단어 N개" for open packs (each pack is its own small lazy chunk).
  useEffect(() => {
    let alive = true;
    for (const id of openIds) {
      void packs.loadPack(id).then((result) => {
        if (alive && result.ok) setWordCounts((c) => ({ ...c, [id]: result.pack.words.length }));
      });
    }
    return () => {
      alive = false;
    };
    // openIds is derived from grade and the static catalog
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [packs, grade]);

  // Back from a round that just counted today's attendance: the mascot hops once, half-hearted size (streak-screens.md 1절).
  const [hopOnEntry] = useState(() => consumeAttendanceJustCounted(profileId));
  useEffect(() => {
    if (!hopOnEntry) return undefined;
    let off = 0;
    const on = window.setTimeout(() => {
      setMascotHappy(1);
      off = window.setTimeout(() => {
        setMascotHappy(0);
      }, 600);
    }, 500);
    return () => {
      window.clearTimeout(on);
      window.clearTimeout(off);
    };
  }, [hopOnEntry]);

  // Back from a round that earned stickers: the sticker button bumps once (sticker-screens.md 4-1).
  const [bumpOnEntry] = useState(() => consumeStickersJustEarned(profileId));
  const [bump, setBump] = useState(false);
  useEffect(() => {
    if (!bumpOnEntry || reduceMotion) return undefined;
    const id = window.setTimeout(() => {
      setBump(true);
    }, 500);
    return () => {
      window.clearTimeout(id);
    };
  }, [bumpOnEntry, reduceMotion]);

  // Welcome back after a break (streak-screens.md 2-4): current 0 with a best on record, today not yet played, once per day per session.
  const welcomeDay = kstDay(new Date());
  const [showWelcome, setShowWelcome] = useState(() => {
    if (!profile) return false;
    const a = store.loadProgress(profile.id).attendance;
    const view = streakView(a, new Date());
    if (view.streak !== 0 || view.best < 1 || view.attended) return false;
    if (welcomed.get(profile.id) === welcomeDay) return false;
    welcomed.set(profile.id, welcomeDay);
    return true;
  });
  useEffect(() => {
    if (!showWelcome) return undefined;
    const timer = window.setTimeout(() => {
      setShowWelcome(false);
    }, WELCOME_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [showWelcome]);

  // The one-time grade question: after the home has landed, and only when no other popup is up.
  const quiet = !showWelcome && !lockedPanel;
  useEffect(() => {
    if (!asking || dialog !== 'none' || !quiet) return undefined;
    const timer = window.setTimeout(
      () => {
        setDialog('confirm');
      },
      reduceMotion ? CONFIRM_DELAY_REDUCED_MS : CONFIRM_DELAY_MS,
    );
    return () => {
      window.clearTimeout(timer);
    };
  }, [asking, dialog, quiet, reduceMotion]);

  // The locked-pack panel closes by itself, or on a tap anywhere outside it.
  useEffect(() => {
    if (!lockedPanel) return undefined;
    const timer = window.setTimeout(() => {
      setLockedPanel(null);
    }, PANEL_MS);
    const onDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (target && panelRef.current?.contains(target)) return;
      if (target instanceof Element && target.closest('[data-locked="true"]')) return;
      setLockedPanel(null);
    };
    document.addEventListener('pointerdown', onDown);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('pointerdown', onDown);
    };
  }, [lockedPanel]);

  if (!profile) return null;
  const answerYes = () => {
    const next = confirmCurrentGrade(profile);
    persistProfile(next);
    enterProfile(next);
    setAsking(false);
    setDialog('none');
    setMascotHappy((n) => n + 1);
    window.setTimeout(() => {
      setMascotHappy(0);
      chipRef.current?.focus({ preventScroll: true });
    }, 600);
  };
  /** Leaving the sheet from the question without a change still answers the question (it never comes back). */
  const cancelSheet = () => {
    if (dialog !== 'sheet') return;
    if (asking) {
      const next = confirmCurrentGrade(profile);
      persistProfile(next);
      enterProfile(next);
      setAsking(false);
    }
    setDialog('none');
  };
  const applyGrade = (next: Grade) => {
    if (dialog !== 'sheet') return;
    // Saved now; the screen (mood group, copy) follows once the sheet has slid away.
    persistProfile(changeGrade(profile, next));
    setPendingGrade(next);
    setAsking(false);
    setDialog('none');
  };
  const sheetClosed = () => {
    if (pendingGrade !== null) {
      if (gradeToBand(pendingGrade) !== gradeToBand(profile.grade)) setFadeMascot(true);
      enterProfile(changeGrade(profile, pendingGrade));
      setPendingGrade(null);
    }
    chipRef.current?.focus({ preventScroll: true });
  };
  const tone = GAME_TONE[band];
  const talkTone = TALK_TONE[band];
  const progress = grantDecor(store.loadProgress(profile.id), band, DECOR_CATALOG, new Date()).progress;
  const usage = store.loadUsage(profile.id);
  const nextTalk = pickHomeTalk(talks.listScenes(), grade, progress.talks, (id) => isTalkAvailable(id));
  const now = new Date();
  const streak = streakView(progress.attendance, now);
  const newSticker = hasUnseen(progress, STICKER_CATALOG);
  const left = playsLeftToday(usage, now);
  const todayPack = todayPackId(
    progress.lastPackId,
    grade,
    undefined,
    list.filter((p) => p.grade === grade).map((p) => p.id),
  );
  // Open packs first, then the child's own grade, then catalog order (grade, order) as the sort is stable.
  const rank = (p: PackSummary) => Number(isPackOpen(p.id, grade)) * 2 + Number(p.grade === grade);
  const sorted = [...list].sort((a, b) => rank(b) - rank(a));
  const initial = Array.from(profile.nickname)[0] ?? '';
  const rise = (i: number) => ({ ...RISE_IN, transition: { ...RISE_IN_TIMING, delay: i * STAGGER_S } });
  const play = (packId: string) => {
    navigate({ name: 'play', game: playableGame(progress.game), packId });
  };
  // The chosen game is saved with the record (ADR 0013 4절) and the chips redraw from it.
  const pickGame = (game: GameId) => {
    store.saveProgress(profile.id, { ...store.loadProgress(profile.id), game });
    setShelfTick((n) => n + 1);
  };

  return (
    <main className={`home${lockedPanel ? ' home--panel' : ''}`} data-testid="home-screen">
      {band === '1-2' ? (
        <div className="home-sky" aria-hidden="true" data-testid="home-sky">
          <svg className="home-sky-edge" viewBox="0 0 400 32" preserveAspectRatio="none">
            <path d="M0 0H400V12C360 32 330 4 290 18S220 30 190 14 120 2 80 20 20 26 0 12Z" />
          </svg>
          <span className="home-cloud home-cloud--a" />
          <span className="home-cloud home-cloud--b" />
        </div>
      ) : null}

      {/* Two columns on wide landscape screens (T100); display: contents in portrait, so nothing moves there. */}
      <div className="home-col home-col--main">
        <motion.header className="home-greet" data-entrance {...rise(0)}>
          <span className="home-initial" aria-hidden="true">
            {initial}
          </span>
          <h1 className="home-nickname">{profile.nickname}</h1>
          {pendingBoxes(progress) > 0 ? (
            <button
              type="button"
              className="home-chest"
              data-testid="box-shelf"
              data-count={pendingBoxes(progress)}
              onClick={() => {
                setShelfCount(pendingBoxes(progress));
                setShelfOpen(true);
              }}
            >
              <TreasureBox state={boxWaitState(band)} size={36} />
              <span className="home-chest-count">
                <span className="sr-only">{BOX_CHIP.before}</span>
                {pendingBoxes(progress)}
                <span className="sr-only">{BOX_CHIP.after}</span>
              </span>
            </button>
          ) : null}
          <span className="home-parent">
            <IconButton
              icon="lock"
              className="home-parent-btn"
              data-testid="parent-entry"
              aria-label="부모님"
              onClick={() => {
                navigate(PARENT_ROUTE);
              }}
            />
            {resetWaiting ? (
              <span className="home-parent-dot" data-testid="parent-reset-dot" role="img" aria-label="재설정 대기 중" />
            ) : null}
          </span>
          <motion.span
            className="home-book"
            animate={bump ? { scale: [1, 1.15, 1] } : { scale: 1 }}
            transition={{ duration: 0.28, ease: [0.34, 1.56, 0.64, 1] }}
          >
            <IconButton
              icon="sticker"
              className="home-book-btn"
              data-testid="sticker-book-button"
              data-new={newSticker}
              aria-label={newSticker ? '스티커 도감, 새 스티커 있음' : '스티커 도감'}
              onClick={() => {
                navigate(STICKERS_ROUTE);
              }}
            />
            {newSticker ? (
              <motion.span
                className="home-book-dot"
                data-testid="sticker-book-dot"
                aria-hidden="true"
                initial={reduceMotion ? false : { scale: 0 }}
                animate={{ scale: [0, 1.3, 1] }}
                transition={{ duration: 0.36, delay: bumpOnEntry ? 0.5 : 0, ease: [0.34, 1.56, 0.64, 1] }}
              >
                <span className="home-book-dot-inner" />
              </motion.span>
            ) : null}
          </motion.span>
        </motion.header>

        <motion.div className="home-grade" data-entrance {...rise(0)}>
          <GradeChip
            ref={chipRef}
            grade={grade}
            highlight={dialog === 'confirm'}
            onPress={() => {
              setDialog('sheet');
            }}
          />
        </motion.div>

        <motion.div className="home-card" data-entrance {...rise(1)}>
          <section className="home-stars" aria-label={`내 별 ${progress.stars}개`}>
            <div className="home-stars-text">
              {band !== '1-2' ? <p className="home-stars-label">내 별</p> : null}
              <p className="home-stars-value" aria-hidden="true">
                <StarIcon filled size={32} />
                <CountUp from={previousStars} to={progress.stars} reduceMotion={reduceMotion} testId="home-star-count" />
              </p>
            </div>
            <motion.button
              type="button"
              className="home-mascot"
              tabIndex={-1}
              animate={mascotHappy > 0 && !reduceMotion ? { y: [0, band === '5-6' ? -4 : -8, 0] } : { y: 0 }}
              transition={{ duration: 0.28, ease: [0.34, 1.56, 0.64, 1] }}
              onClick={() => {
                setMascotHappy((n) => n + 1);
                window.setTimeout(() => {
                  setMascotHappy(0);
                }, 600);
              }}
            >
              {/* Keyed by mood group: after a grade change that crosses groups the new size fades in (no size animation). */}
              <motion.span
                key={band}
                className="home-mascot-fade"
                initial={fadeMascot && !reduceMotion ? { opacity: 0 } : false}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.2 }}
              >
                <Mascot
                  expression={mascotHappy > 0 || showWelcome ? 'happy' : 'default'}
                  size="var(--mascot-home-size)"
                  wear={homeWear(progress)}
                />
              </motion.span>
            </motion.button>
            <AnimatePresence>
              {showWelcome ? (
                <SpeechBubble
                  key="welcome"
                  className="home-welcome"
                  testId="welcome-bubble"
                  text={band === '5-6' ? '어서 와요, 반가워요!' : '다시 만나서 반가워!'}
                  onDismiss={() => {
                    setShowWelcome(false);
                  }}
                />
              ) : null}
            </AnimatePresence>
          </section>
          <StreakPanel band={band} view={streak} reduceMotion={reduceMotion} />
          {SEASONS.map((season) => (
            <SeasonGiftLine key={season.id} season={season} progress={progress} catalog={DECOR_CATALOG} band={band} now={now} />
          ))}
        </motion.div>

        <motion.div className="home-cta-wrap" data-entrance {...rise(2)}>
          <Button
            className={`home-cta${left === 0 ? ' home-cta--rest' : ''}`}
            data-testid="today-button"
            onClick={() => {
              // First tap toward a round: wake Web Audio inside the gesture (autoplay policy, iOS).
              unlock();
              play(todayPack);
            }}
          >
            <span className="home-cta-tile" aria-hidden="true">
              <Icon name="play" size={28} />
            </span>
            <span className="home-cta-text">
              <span className="home-cta-title">오늘의 한 판</span>
              <span className="home-cta-game" data-testid="cta-game">
                {GAME_FULL_NAMES[playableGame(progress.game)]}
              </span>
              {!ACCESS_LIMITS_ENABLED ? null : band === '1-2' ? (
                <span className="home-cta-dots">
                  <span aria-hidden="true" className="home-cta-stars">
                    {Array.from({ length: FREE_DAILY_PLAYS }, (_, i) => (
                      <StarIcon key={i} filled={i < left} size={20} />
                    ))}
                  </span>
                  <span className="sr-only" data-testid="plays-left">
                    {playsLeftLabel(left)}
                  </span>
                </span>
              ) : (
                <span className="home-cta-sub" data-testid="plays-left">
                  {playsLeftLabel(left)}
                </span>
              )}
            </span>
          </Button>
          <GameChips band={band} value={playableGame(progress.game)} onChange={pickGame} />
        </motion.div>
      </div>

      <div className="home-col home-col--packs" data-testid="home-packs-column">
        {nextTalk ? (
          <motion.div className="home-talk-wrap" data-entrance {...rise(3)}>
            <TalkEntry
              title={talkTone.entryTitle}
              subtitle={talkEntrySub(band, nextTalk)}
              onPress={() => {
                unlock();
                navigate({ name: 'talk', sceneId: nextTalk.id });
              }}
            />
          </motion.div>
        ) : null}

        <div className="home-closet-wrap">
          <ClosetEntry
            band={band}
            owned={DECOR_CATALOG.filter((d) => d.source.by !== 'default' && ownsDecor(progress, d)).length}
            total={DECOR_CATALOG.length - 1}
            hasNew={hasUnseenIn(progress, DECOR_CATALOG, 'wear')}
            onPress={() => {
              navigate(CLOSET_ROUTE);
            }}
          />
        </div>
        <div className="home-closet-wrap">
          <ClosetEntry
            band={band}
            variant="room"
            owned={0}
            total={0}
            hasNew={hasUnseenIn(progress, DECOR_CATALOG, 'room')}
            onPress={() => {
              navigate(ROOM_ROUTE);
            }}
          />
        </div>

        <motion.h2 className="home-section" data-entrance {...rise(4)}>
          단어팩
        </motion.h2>
        <ul className="home-packs">
          {sorted.map((pack, i) => {
            const open = isPackOpen(pack.id, grade);
            const count = wordCounts[pack.id];
            return (
              <PackCard
                key={pack.id}
                icon={pack.icon}
                title={pack.titleKo}
                subtitle={open && band !== '1-2' && count !== undefined ? `단어 ${count}개` : null}
                locked={!open}
                lockedNote="부모님과 함께 열어요"
                index={i}
                nudgeKey={nudges[pack.id] ?? 0}
                onPress={() => {
                  if (open) {
                    play(pack.id);
                    return;
                  }
                  setNudges((n) => ({ ...n, [pack.id]: (n[pack.id] ?? 0) + 1 }));
                  setLockedPanel((p) => ({ packId: pack.id, key: (p?.key ?? 0) + 1 }));
                }}
              />
            );
          })}
        </ul>
      </div>

      <InstallButton band={band} />

      <GradeConfirm
        open={dialog === 'confirm'}
        grade={grade}
        onYes={answerYes}
        onChange={() => {
          setDialog('sheet');
        }}
      />
      <AnimatePresence>
        {shelfOpen && shelfCount > 0 ? (
          <BoxDialog
            key="shelf"
            band={band}
            count={shelfCount}
            onOpen={() => {
              const opening = openOneBox(store, profile.id, band);
              setShelfTick((n) => n + 1);
              return opening;
            }}
            onClose={() => {
              setShelfOpen(false);
              setShelfTick((n) => n + 1);
            }}
            onBook={(id) => {
              markBookFocus(profile.id, [id]);
              navigate(STICKERS_ROUTE);
            }}
            onWear={(items) => {
              const now = store.loadProgress(profile.id);
              store.saveProgress(profile.id, { ...now, outfit: wearNewItems(now.outfit, items) });
              setShelfOpen(false);
              navigate(CLOSET_ROUTE);
            }}
            onPlace={(items) => {
              const now = store.loadProgress(profile.id);
              store.saveProgress(profile.id, { ...now, roomGrid: placeNewItemsInGrid(now, items) });
              setShelfOpen(false);
              navigate(ROOM_ROUTE);
            }}
          />
        ) : null}
      </AnimatePresence>
      <GradeSheet open={dialog === 'sheet'} grade={grade} onChange={applyGrade} onCancel={cancelSheet} onExitComplete={sheetClosed} />

      <AnimatePresence>
        {lockedPanel ? (
          <motion.div
            ref={panelRef}
            key="locked"
            className="home-locked"
            role="status"
            aria-live="polite"
            data-testid="locked-panel"
            initial={{ opacity: 0, y: 32 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 0.28, ease: [0.34, 1.56, 0.64, 1] } }}
            exit={{ opacity: 0, y: 16, transition: { duration: 0.16 } }}
          >
            <Mascot expression="happy" size={band === '1-2' ? 72 : 64} />
            <div className="home-locked-body">
              <p className="home-locked-text">{tone.lockedBubble}</p>
              <Button
                variant="secondary"
                onClick={() => {
                  play(todayPackId(undefined, grade));
                }}
              >
                {tone.tryFreePack}
              </Button>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </main>
  );
}
