import { DEFAULT_GRADE, gradeToBand } from '../../lib/grade';
import { useEffect, useRef, useState } from 'react';
import { Button } from '../../components/Button';
import { Mascot } from '../../components/Mascot';
import type { DictationSentence } from '../../data/dictationSchema';
import { createBundledDictationSource } from '../../data/dictationSource';
import type { Word } from '../../data/schema';
import { DECOR_CATALOG } from '../../data/decorSource';
import { SEASONS } from '../../data/seasonSource';
import { STICKER_CATALOG } from '../../data/stickerSource';
import { useRoute } from '../../hooks/useRoute';
import { canStartPlay, isLastPlayToday, recordPlayFinished } from '../../lib/access/dailyPlays';
import { isPackOpen } from '../../lib/access/packs';
import { createDictationRound } from '../../lib/game/dictationRound';
import { createListenRound, LISTEN_CONFIG } from '../../lib/game/listen';
import type { RoundOutcome } from '../../lib/game/round';
import { SPELLING_CONFIG, createSpellingRound } from '../../lib/game/spelling';
import { starsToday } from '../../lib/learning';
import { createSeededRng } from '../../lib/random';
import { wearNewItems } from '../../lib/decorEdit';
import { placeNewItemsInGrid } from '../../lib/roomGrid';
import { CLOSET_ROUTE, HOME_ROUTE, ROOM_ROUTE, STICKERS_ROUTE, type GameId } from '../../lib/route';
import { settleRound, type RoundRewards } from '../../lib/settleRound';
import { useAppStore, usePackSource } from '../dataContext';
import { LimitScreen } from '../limit/LimitScreen';
import { markAttendanceJustCounted } from '../home/attendanceFlag';
import { useProfile } from '../profileContext';
import { openOneBox } from '../result/openOneBox';
import { ResultScreen } from '../result/ResultScreen';
import { markBookFocus, markStickersJustEarned } from '../stickers/stickerFlag';
import { DictationScreen } from './dictation/DictationScreen';
import { ListenScreen } from './listen/ListenScreen';
import { SpellingScreen } from './spelling/SpellingScreen';
import './PlayScreen.css';

type Loaded =
  | { readonly status: 'loading' }
  | { readonly status: 'failed' }
  | {
      readonly status: 'ready';
      readonly words: readonly Word[];
      readonly others: readonly Word[];
      /** Dictation only: the grade's sentences and the grade below's (to top up). */
      readonly sentences: readonly DictationSentence[];
    };

interface Finished {
  readonly outcome: RoundOutcome;
  readonly rewards: RoundRewards;
  readonly starTotal: number;
  readonly lastToday: boolean;
}

const newSeed = () => Math.floor(Math.random() * 2 ** 32);

/** Sentence files are lazy chunks, fetched when a dictation round opens (ADR 0017 14-3). */
const dictationSource = createBundledDictationSource();

/**
 * /play/:game/:packId (ADR 0009 2절): the daily limit check, one round, then its result on the same URL.
 * A finished round is saved once, from the event that ends it; a reload starts a new round (nothing doubles).
 */
export default function PlayScreen({ game, packId }: { game: GameId; packId: string }) {
  const { profile } = useProfile();
  const store = useAppStore();
  const packs = usePackSource();
  const { navigate } = useRoute();
  const grade = profile?.grade ?? DEFAULT_GRADE;
  const band = gradeToBand(grade);
  const profileId = profile?.id ?? '';
  const open = isPackOpen(packId, grade);

  const [loaded, setLoaded] = useState<Loaded>({ status: 'loading' });
  const [limited, setLimited] = useState(() => !canStartPlay(store.loadUsage(profileId), new Date()));
  const [seed, setSeed] = useState(newSeed);
  const [finished, setFinished] = useState<Finished | null>(null);
  const savedSeeds = useRef(new Set<number>());
  // The review list as it was when this round was built: saving the round changes it, and the round must not change with it.
  const [review, setReview] = useState(() => store.loadProgress(profileId).review);

  // Locked packs never start (T40); the home screen explains them instead.
  useEffect(() => {
    if (!open) navigate(HOME_ROUTE, { replace: true });
  }, [open, navigate]);

  useEffect(() => {
    if (!open) return undefined;
    let alive = true;
    const others = packs.listPacks(grade).filter((p) => p.id !== packId);
    const grades = game === 'dictation' ? (grade > 1 ? [grade, grade - 1] : [grade]) : [];
    const sentences = Promise.all(grades.map((g) => dictationSource.loadSentences(g as typeof grade)));
    void Promise.all([Promise.all([packs.loadPack(packId), ...others.map((p) => packs.loadPack(p.id))]), sentences]).then(([[main, ...rest], loadedSentences]) => {
      if (!alive) return;
      if (!main.ok) {
        setLoaded({ status: 'failed' });
        return;
      }
      setLoaded({
        status: 'ready',
        words: main.pack.words,
        others: rest.flatMap((r) => (r.ok ? r.pack.words : [])),
        sentences: loadedSentences.flatMap((r) => (r.ok ? r.sentences : [])),
      });
    });
    return () => {
      alive = false;
    };
  }, [open, packs, packId, grade, game]);

  if (!profile || !open) return null;
  const home = () => {
    navigate(HOME_ROUTE);
  };

  if (limited) {
    return <LimitScreen band={band} starsToday={starsToday(store.loadProgress(profileId), new Date())} onHome={home} />;
  }
  if (loaded.status === 'loading') {
    return <main className="play-wait" data-testid="play-loading" aria-busy="true" />;
  }

  const rng = createSeededRng(seed);
  const listenRound =
    game === 'listen' && loaded.status === 'ready'
      ? createListenRound({ packWords: loaded.words, otherWords: loaded.others, config: LISTEN_CONFIG[grade], rng })
      : null;
  const spellingRound =
    game === 'spelling' && loaded.status === 'ready'
      ? createSpellingRound({ packWords: loaded.words, otherWords: loaded.others, config: SPELLING_CONFIG[grade], rng })
      : null;
  const dictationRound =
    game === 'dictation' && loaded.status === 'ready'
      ? createDictationRound({
          grade,
          sentences: loaded.sentences,
          packId,
          packWordIds: new Set(loaded.words.map((w) => w.id)),
          review,
          rng,
        })
      : null;
  const round = game === 'dictation' ? dictationRound : game === 'spelling' ? spellingRound : listenRound;
  if (!round?.ok) {
    return (
      <main className="play-wait" data-testid="play-unavailable">
        <Mascot expression="surprised" size="var(--mascot-game-size)" />
        <p className="play-wait-note">이 팩은 지금 열 수 없어요</p>
        <Button onClick={home}>홈으로</Button>
      </main>
    );
  }
  if (finished) {
    const answers: readonly Word[] = listenRound?.ok ? listenRound.questions.map((q) => q.answer) : spellingRound?.ok ? spellingRound.questions.map((q) => q.answer) : [];
    const words = new Map<string, Word>(answers.map((w) => [w.id, w]));
    const sentences = new Map<string, DictationSentence>(dictationRound?.ok ? dictationRound.questions.map((q) => [q.sentence.id, q.sentence]) : []);
    return (
      <ResultScreen
        outcome={finished.outcome}
        rewards={finished.rewards}
        words={words}
        sentences={sentences}
        band={band}
        starTotal={finished.starTotal}
        lastToday={finished.lastToday}
        onStickerBook={() => {
          markBookFocus(profileId, finished.rewards.stickers.map((d) => d.id));
          navigate(STICKERS_ROUTE);
        }}
        onOwnedBook={(id) => {
          markBookFocus(profileId, [id]);
          navigate(STICKERS_ROUTE);
        }}
        onWearItems={(items) => {
          const now = store.loadProgress(profileId);
          store.saveProgress(profileId, { ...now, outfit: wearNewItems(now.outfit, items) });
          navigate(CLOSET_ROUTE);
        }}
        onPlaceItems={(items) => {
          const now = store.loadProgress(profileId);
          store.saveProgress(profileId, { ...now, roomGrid: placeNewItemsInGrid(now, items) });
          navigate(ROOM_ROUTE);
        }}
        onOpenBox={() => openOneBox(store, profileId, band)}
        onBoxBook={(id) => {
          markBookFocus(profileId, [id]);
          navigate(STICKERS_ROUTE);
        }}
        onHome={home}
        onAgain={() => {
          if (!canStartPlay(store.loadUsage(profileId), new Date())) {
            setLimited(true);
            return;
          }
          setFinished(null);
          setReview(store.loadProgress(profileId).review);
          setSeed(newSeed());
        }}
      />
    );
  }

  const finish = (outcome: RoundOutcome) => {
    if (savedSeeds.current.has(seed)) return;
    savedSeeds.current.add(seed);
    const now = new Date();
    const before = store.loadProgress(profileId);
    // Everything the round changes is worked out in one place, then saved once (ADR 0009 T16, ADR 0013 2절).
    const { progress, rewards } = settleRound({ progress: before, outcome, packId, game, catalog: STICKER_CATALOG, band, decor: DECOR_CATALOG, seasons: SEASONS, now });
    markStickersJustEarned(profileId, rewards.stickers.map((d) => d.id));
    if (rewards.streak) markAttendanceJustCounted(profileId);
    const usage = recordPlayFinished(store.loadUsage(profileId), now);
    store.saveProgress(profileId, progress);
    store.saveUsage(profileId, usage);
    setFinished({ outcome, rewards, starTotal: progress.stars, lastToday: isLastPlayToday(usage, now) });
  };

  return (
    <div data-testid="play-screen" data-game={game} data-pack={packId}>
      {game === 'dictation' && dictationRound?.ok ? (
        <DictationScreen
          key={seed}
          questions={dictationRound.questions}
          band={band}
          grade={grade}
          canStart={() => canStartPlay(store.loadUsage(profileId), new Date())}
          onLimit={() => {
            setLimited(true);
          }}
          onFinish={(outcome) => {
            finish(outcome);
          }}
          onQuit={home}
          onOpenSpelling={() => {
            navigate({ name: 'play', game: 'spelling', packId });
          }}
          keyboardFirst={store.loadProgress(profileId).dictMode === 'keyboard'}
          onModeChange={(mode) => {
            store.setDictMode(profileId, mode);
          }}
        />
      ) : game === 'spelling' && spellingRound?.ok ? (
        <SpellingScreen
          key={seed}
          questions={spellingRound.questions}
          band={band}
          grade={grade}
          canStart={() => canStartPlay(store.loadUsage(profileId), new Date())}
          onLimit={() => {
            setLimited(true);
          }}
          onFinish={(outcome) => {
            finish(outcome);
          }}
          onQuit={home}
        />
      ) : listenRound?.ok ? (
        <ListenScreen
          key={seed}
          questions={listenRound.questions}
          band={band}
          grade={grade}
          canStart={() => canStartPlay(store.loadUsage(profileId), new Date())}
          onLimit={() => {
            setLimited(true);
          }}
          onFinish={(outcome) => {
            finish(outcome);
          }}
          onQuit={home}
        />
      ) : null}
    </div>
  );
}
