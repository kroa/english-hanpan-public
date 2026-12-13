import { AnimatePresence, motion, useReducedMotion, type MotionProps } from 'framer-motion';
import { useEffect, useState } from 'react';
import { Button } from '../../components/Button';
import { Chip } from '../../components/Chip';
import { ConfettiBurst } from '../../components/ConfettiBurst';
import { Icon } from '../../components/Icon';
import { Mascot } from '../../components/Mascot';
import { NavyPill } from '../../components/NavyPill';
import { NewItemCard } from '../../components/NewItemCard';
import { StarIcon } from '../../components/StarIcon';
import { StickerReward } from '../../components/StickerReward';
import { StreakChip } from '../../components/StreakChip';
import { stickerOpenDelayMs } from '../../lib/resultStages';
import type { DecorDef } from '../../data/decorSchema';
import type { DictationSentence } from '../../data/dictationSchema';
import type { Word } from '../../data/schema';
import { isSelfCheckedRound } from '../../lib/game/dictationInk';
import type { RoundOutcome } from '../../lib/game/round';
import { GAME_TONE, scoreNote } from '../../lib/gameTone';
import type { GradeBand } from '../../lib/grade';
import type { RoundRewards } from '../../lib/settleRound';
import { WIDE_LANDSCAPE, useMediaQuery } from '../../hooks/useMediaQuery';
import { useSound } from '../../sound/soundContext';
import { CountUp } from '../home/CountUp';
import { CompanionSays } from '../../companion/CompanionSays';
import { BoxDialog, type BoxOpening } from './BoxDialog';
import { OwnedStickerLine } from './OwnedStickerLine';
import { ReviewSentences, SelfCheckSummary } from './SelfCheckSummary';
import { PerfectCelebration } from './PerfectCelebration';
import './ResultScreen.css';

interface ResultScreenProps {
  outcome: RoundOutcome;
  /** What the round gave (already saved): new stickers, boxes, attendance chip. */
  rewards: RoundRewards;
  /** Words of the round, to show emoji / spelling / meaning on the chips. */
  words: ReadonlyMap<string, Word>;
  /** Sentences of a dictation round, for "다시 볼 문장". */
  sentences?: ReadonlyMap<string, DictationSentence>;
  band: GradeBand;
  /** Star total after this round was added. */
  starTotal: number;
  /** This was the last free round today: no "한 번 더", a calm goodbye instead. */
  lastToday: boolean;
  onStickerBook?: () => void;
  /** The "이미 모은 스티커" line was pressed: open the book at that sticker. */
  onOwnedBook?: (id: string) => void;
  /** Opens the next saved box (changes and saves the record) and says what came out. */
  onOpenBox?: () => BoxOpening;
  /** "입어보기" on the new-item card: put the items on and open the closet. Both item callbacks are needed for the card to show. */
  onWearItems?: (items: readonly DecorDef[]) => void;
  /** "방에 놓기": place the items and open the room. */
  onPlaceItems?: (items: readonly DecorDef[]) => void;
  /** "도감에서 보기" on a box's sticker. */
  onBoxBook?: (id: string) => void;
  onAgain: () => void;
  onHome: () => void;
}

/** The sticker overlay opens after the streak chip (sticker-screens.md 2-4: lib/resultStages), or this long after a tap / reduced motion. */
const STICKER_OPEN_AFTER_TAP_MS = 200;

type Bezier = [number, number, number, number];
const SPRING: Bezier = [0.34, 1.56, 0.64, 1];
const OUT: Bezier = [0.22, 1, 0.36, 1];

/**
 * Result (T15, first-game-screens.md 3절). Shown on the game URL when the round is done. A perfect round starts with the
 * full-screen "다 맞았어요!" celebration (result-reward.md 1절); the usual result starts once it is over.
 */
export function ResultScreen(props: ResultScreenProps) {
  const [celebrating, setCelebrating] = useState(props.rewards.perfect);
  if (celebrating) {
    return (
      <PerfectCelebration
        band={props.band}
        total={props.outcome.total}
        onDone={() => {
          setCelebrating(false);
        }}
      />
    );
  }
  return <ResultBody {...props} afterCelebration={props.rewards.perfect} />;
}

function ResultBody({
  outcome,
  rewards,
  words,
  sentences,
  band,
  starTotal,
  lastToday,
  onStickerBook,
  onOwnedBook,
  onOpenBox,
  onWearItems,
  onPlaceItems,
  onBoxBook,
  afterCelebration,
  onAgain,
  onHome,
}: ResultScreenProps & { afterCelebration: boolean }) {
  const tone = GAME_TONE[band];
  const reduceMotion = useReducedMotion() ?? false;
  const wide = useMediaQuery(WIDE_LANDSCAPE);
  const { play } = useSound();
  const [instant, setInstant] = useState(reduceMotion);
  const { stars, correct, total } = outcome;
  const { streak, stickers } = rewards;
  const note = scoreNote(band, correct, total);
  // A handwriting round is judged by the child: no score line, the "스스로 확인한 결과" card instead (ADR 0018 5절).
  const selfChecked = isSelfCheckedRound(outcome.results);
  const confettiCount = stars === 3 ? undefined : stars === 2 ? 5 : 0;
  const [stickerStage, setStickerStage] = useState<'wait' | 'open' | 'closed'>(stickers.length > 0 ? 'wait' : 'closed');

  // Stars → streak chip → stickers. A tap (instant) shows the result's final state, then the overlay 200ms later.
  useEffect(() => {
    if (stickerStage !== 'wait') return undefined;
    const id = window.setTimeout(
      () => {
        setStickerStage('open');
      },
      instant ? STICKER_OPEN_AFTER_TAP_MS : stickerOpenDelayMs(afterCelebration, streak !== null),
    );
    return () => {
      window.clearTimeout(id);
    };
  }, [stickerStage, instant, afterCelebration, streak]);

  // New decor items come as one card after the sticker show and before the box; it waits for a tap (ADR 0014 3절).
  const items = onWearItems && onPlaceItems ? rewards.items : [];
  const [itemStage, setItemStage] = useState<'wait' | 'open' | 'closed'>(items.length > 0 ? 'wait' : 'closed');
  useEffect(() => {
    if (itemStage !== 'wait' || stickerStage !== 'closed') return undefined;
    const id = window.setTimeout(
      () => {
        setItemStage('open');
      },
      instant ? 200 : stickers.length > 0 ? 400 : stickerOpenDelayMs(afterCelebration, streak !== null),
    );
    return () => {
      window.clearTimeout(id);
    };
  }, [itemStage, stickerStage, instant, stickers.length, afterCelebration, streak]);

  // The box arrives after the stars, the sticker show and the item card, and opens only when the child presses "열기" (15-3 step 4).
  const boxCount = onOpenBox ? rewards.boxes.length : 0;
  const praiseOnly = onOpenBox !== undefined && boxCount === 0 && rewards.boxPraise;
  const [boxStage, setBoxStage] = useState<'wait' | 'open' | 'done'>(boxCount > 0 || praiseOnly ? 'wait' : 'done');
  useEffect(() => {
    if (boxStage !== 'wait' || stickerStage !== 'closed' || itemStage !== 'closed') return undefined;
    const id = window.setTimeout(
      () => {
        setBoxStage('open');
      },
      instant ? 200 : items.length > 0 || stickers.length > 0 ? 400 : stickerOpenDelayMs(afterCelebration, streak !== null),
    );
    return () => {
      window.clearTimeout(id);
    };
  }, [boxStage, stickerStage, itemStage, instant, items.length, stickers.length, afterCelebration, streak]);

  // A new screen starts at the top (the game may have left the page scrolled).
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  // One cheerful sound as the stars pop (a cleanup keeps StrictMode from playing it twice).
  useEffect(() => {
    // The celebration before this already played its own sound.
    if (afterCelebration) return undefined;
    const id = window.setTimeout(() => {
      play(stars >= 2 ? 'celebrate' : 'correct');
    }, 320);
    return () => {
      window.clearTimeout(id);
    };
  }, [play, stars, afterCelebration]);

  const at = (delay: number, from: Record<string, number>, ease: Bezier = OUT, duration = 0.28): MotionProps =>
    instant
      ? // `animate` stays so an element that has not played yet (a tap or a closed dialog came first) lands in its final state.
        { initial: false, animate: { opacity: 1, x: 0, y: 0, scale: 1 }, transition: { duration: 0 } }
      : {
          initial: { opacity: 0, ...from },
          animate: { opacity: 1, x: 0, y: 0, scale: 1 },
          transition: { duration, delay, ease },
        };
  const chip = (id: string, kind: 'known' | 'review') => {
    const w = words.get(id);
    return (
      <Chip key={id} tone={kind} emoji={w?.emoji} word={w?.word ?? id} meaning={tone.showMeaning ? w?.meaningKo : undefined} />
    );
  };

  return (
    <main
      className={selfChecked ? 'result result--self-check' : 'result'}
      data-testid="result-screen"
      data-stars={stars}
      data-stickers={stickers.length}
      data-sticker-stage={stickerStage}
      data-item-stage={itemStage}
      data-items={items.length}
      data-box-stage={boxStage}
      data-boxes={rewards.boxes.length}
      onClick={() => {
        setInstant(true);
      }}
    >
      <div className="result-body">
        {/* Two columns on wide landscape screens (T100); display: contents in portrait, so nothing moves there. */}
        <div className="result-main">
          <motion.div className="result-mascot" {...at(0, { scale: 0.6 }, SPRING, 0.36)}>
            <motion.span
              className="result-mascot-jump"
              animate={!instant && stars === 3 ? { y: [0, -16, 0] } : {}}
              transition={{ duration: 0.5, delay: 0.36 }}
            >
              <Mascot expression={stars === 3 ? 'cheer' : 'happy'} size="var(--result-mascot)" />
            </motion.span>
          </motion.div>
          <motion.h1 className="result-title" {...at(0.2, { y: 12 })}>
            {tone.resultTitle[stars]}
          </motion.h1>
          <div className="result-stars" role="img" aria-label={`별 3개 중 ${stars}개`} data-testid="result-stars">
            {[0, 1, 2].map((i) =>
              i < stars ? (
                <motion.span key={i} className="result-star" data-filled="true" {...at(0.32 + i * 0.16, { scale: 0 }, SPRING)}>
                  <StarIcon filled size={72} />
                </motion.span>
              ) : (
                <span key={i} className="result-star result-star--empty" data-filled="false">
                  <StarIcon filled={false} size={72} />
                </span>
              ),
            )}
          </div>
          {selfChecked ? (
            <motion.div {...at(0.8, { y: 12 })}>
              <SelfCheckSummary results={outcome.results} band={band} />
            </motion.div>
          ) : (
          <motion.p className="result-score" data-testid="result-score" {...at(0.8, { scale: 0.6 }, SPRING, 0.36)}>
            <span className="sr-only">{`${total}문제 중 ${correct}문제 정답`}</span>
            <span aria-hidden="true">
              <CountUp from={0} to={correct} reduceMotion={instant} delayMs={800} durationMs={400} /> / {total}
            </span>
          </motion.p>
          )}
          {note && !selfChecked ? <p className="result-note">{note}</p> : null}
          {!instant && confettiCount !== 0 ? (
            <div className="result-confetti">
              <ConfettiBurst {...(confettiCount === undefined ? {} : { count: confettiCount })} />
            </div>
          ) : null}
          {/* The rewards sit side by side under the self-check card so the 390×844 result fits above the button bar. */}
          <div className="result-rewards" data-testid="result-rewards">
          <motion.div className="result-pill" {...at(1, { scale: 0.9 }, SPRING)}>
            <NavyPill label={`별 ${stars}개 받았어요. 내 별 ${starTotal}개`}>
              <StarIcon filled size={24} />
              <span>+{stars}</span>
              {band !== '1-2' ? (
                <>
                  <span className="navy-pill-sep" aria-hidden="true" />
                  <span className="navy-pill-soft">내 별 {starTotal}</span>
                </>
              ) : null}
            </NavyPill>
          </motion.div>

          {rewards.ownedAgain ? (
            <OwnedStickerLine
              def={rewards.ownedAgain}
              band={band}
              instant={instant}
              onShow={() => {
                play('sticker');
              }}
              onOpen={() => {
                if (rewards.ownedAgain) onOwnedBook?.(rewards.ownedAgain.id);
              }}
            />
          ) : null}

          {streak ? (
            <StreakChip
              band={band}
              result={streak}
              instant={instant}
              onShow={() => {
                play('streak');
              }}
            />
          ) : null}
          <CompanionSays trigger={stars >= 2 ? 'correct-cheer' : 'wrong-retry'} seed={starTotal} />
          </div>
        </div>
        <div
          className="result-side"
          {...(wide ? { tabIndex: 0, role: 'region', 'aria-label': '단어 목록' } : {})}
        >
          {outcome.knownWordIds.length > 0 ? (
            <motion.section className="result-words" data-testid="known-words" {...at(1.1, { y: 16 }, SPRING)}>
              <h2 className="result-words-title">{tone.knownTitle}</h2>
              <ul className="result-chips">{outcome.knownWordIds.map((id) => chip(id, 'known'))}</ul>
            </motion.section>
          ) : null}
          {outcome.reviewWordIds.length > 0 ? (
            <motion.section className="result-words" data-testid="review-words" {...at(1.18, { y: 16 }, SPRING)}>
              <h2 className="result-words-title">{tone.reviewTitle}</h2>
              <ul className="result-chips">{outcome.reviewWordIds.map((id) => chip(id, 'review'))}</ul>
            </motion.section>
          ) : null}
          {sentences && outcome.reviewSentenceIds.length > 0 ? (
            <motion.div {...at(1.18, { y: 16 }, SPRING)}>
              <ReviewSentences ids={outcome.reviewSentenceIds} sentences={sentences} band={band} />
            </motion.div>
          ) : null}
        </div>
      </div>

      <motion.div className="result-bar" {...at(1.3, { y: 24 })}>
        <div className="result-bar-inner">
          {lastToday ? (
            <>
              <p className="result-done" data-testid="result-done">
                오늘 3판 완료! 내일 또 만나요
              </p>
              <Button className="result-primary" onClick={onHome}>
                홈으로
              </Button>
            </>
          ) : (
            <>
              <Button className="result-primary" onClick={onAgain}>
                {band === '1-2' ? <Icon name="play" /> : null}한 번 더
              </Button>
              <Button variant="secondary" onClick={onHome}>
                홈으로
              </Button>
            </>
          )}
        </div>
      </motion.div>

      <AnimatePresence>
        {itemStage === 'open' && onWearItems && onPlaceItems ? (
          <NewItemCard
            key="items"
            band={band}
            items={items}
            onSound={() => {
              play('sticker');
            }}
            onWear={() => {
              setItemStage('closed');
              onWearItems(items);
            }}
            onPlace={() => {
              setItemStage('closed');
              onPlaceItems(items);
            }}
            onClose={() => {
              setInstant(true);
              setItemStage('closed');
            }}
          />
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {boxStage === 'open' && onOpenBox ? (
          <BoxDialog
            key="boxes"
            band={band}
            count={Math.max(1, boxCount)}
            praiseOnly={praiseOnly}
            kinds={rewards.boxes}
            onOpen={onOpenBox}
            onClose={() => {
              // The result keeps playing its own entrance behind the dialog; closing does not skip it.
              setBoxStage('done');
            }}
            onBook={(id) => {
              setBoxStage('done');
              onBoxBook?.(id);
            }}
            onWear={
              onWearItems
                ? (itemsToWear) => {
                    setBoxStage('done');
                    onWearItems(itemsToWear);
                  }
                : undefined
            }
            onPlace={
              onPlaceItems
                ? (itemsToPlace) => {
                    setBoxStage('done');
                    onPlaceItems(itemsToPlace);
                  }
                : undefined
            }
          />
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {stickerStage === 'open' ? (
          <StickerReward
            key="stickers"
            band={band}
            stickers={stickers}
            onSound={() => {
              play('sticker');
            }}
            onBook={() => {
              setStickerStage('closed');
              onStickerBook?.();
            }}
            onClose={() => {
              // Back to the result's final state; stars and chip do not play again.
              setInstant(true);
              setStickerStage('closed');
            }}
          />
        ) : null}
      </AnimatePresence>
    </main>
  );
}
