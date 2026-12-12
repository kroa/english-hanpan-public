import { motion } from 'framer-motion';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '../../components/Button';
import { ConfettiBurst } from '../../components/ConfettiBurst';
import { Icon } from '../../components/Icon';
import { IconButton } from '../../components/IconButton';
import { Mascot } from '../../components/Mascot';
import { StarIcon } from '../../components/StarIcon';
import type { UnitWord } from '../../data/courseSchema';
import { useRoute } from '../../hooks/useRoute';
import { coursesForBand } from '../../lib/course/courseList';
import { settleCourseReview } from '../../lib/course/settleUnit';
import { buildReviewRound } from '../../lib/game/courseQuestions';
import { roundOutcome, type QuestionResult, type RoundOutcome } from '../../lib/game/round';
import { createSeededRng } from '../../lib/random';
import { HOME_ROUTE } from '../../lib/route';
import { useSpeech } from '../../sound/speechContext';
import { useAppStore } from '../dataContext';
import { useProfile } from '../profileContext';
import { ChoiceRound } from './ChoiceRound';
import { COURSES, unitSource } from './courseSources';
import './UnitScreen.css';

const newSeed = () => Math.floor(Math.random() * 2 ** 32);

/** Every word of the band's free units: the pool the review ids are looked up in and the wrong choices come from. */
async function loadPool(bandCourses: readonly { readonly id: string; readonly units: readonly { readonly id: string; readonly free: boolean }[] }[]): Promise<UnitWord[]> {
  const loads = bandCourses.flatMap((c) => c.units.filter((u) => u.free).map((u) => unitSource.load(c.id, u.id)));
  const results = await Promise.all(loads);
  return results.flatMap((r) => (r.ok ? [...r.unit.words] : []));
}

/**
 * /course-review (T171): one round of the words missed in course units (at most 10 questions). It gives stars and updates the
 * review list and word stats, but never changes the unit progress (`courseDone`).
 */
export default function CourseReviewScreen() {
  const { profile } = useProfile();
  const store = useAppStore();
  const speech = useSpeech();
  const { navigate } = useRoute();
  const [pool, setPool] = useState<UnitWord[] | null>(null);
  const [stage, setStage] = useState<'intro' | 'quiz' | 'result'>('intro');
  const [seed, setSeed] = useState(newSeed);
  const [finished, setFinished] = useState<RoundOutcome | null>(null);
  const saved = useRef(new Set<number>());
  const profileId = profile?.id ?? '';
  const bandCourses = useMemo(() => (profile ? coursesForBand(profile.ageBand, COURSES) : []), [profile]);
  const empty = profile !== null && bandCourses.length === 0;
  const progress = profile ? store.loadProgress(profileId) : null;
  const reviewIds = progress?.courseReview;

  useEffect(() => {
    if (empty) navigate(HOME_ROUTE, { replace: true });
  }, [empty, navigate]);

  useEffect(() => {
    if (bandCourses.length === 0) return undefined;
    let alive = true;
    void loadPool(bandCourses).then((words) => {
      if (alive) setPool(words);
    });
    return () => {
      alive = false;
    };
  }, [bandCourses]);

  // The questions are fixed when the round starts (the review list changes when it ends).
  const questions = useMemo(
    () => (pool ? buildReviewRound(reviewIds ?? [], pool, createSeededRng(seed), { listen: speech.supported }) : []),
    // reviewIds is read at the start of a round only
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pool, seed, speech.supported],
  );

  if (!profile || empty) return null;
  if (!pool) return <main className="unit-wait" data-testid="review-loading" aria-busy="true" />;

  const finish = (results: readonly QuestionResult[]) => {
    if (saved.current.has(seed)) return;
    saved.current.add(seed);
    const outcome = roundOutcome(results);
    store.saveProgress(profileId, settleCourseReview(store.loadProgress(profileId), outcome, new Date()));
    setFinished(outcome);
    setStage('result');
  };

  if (stage === 'result' && finished) {
    const left = store.loadProgress(profileId).courseReview?.length ?? 0;
    return (
      <main className="unit-result" data-testid="review-result" data-stars={finished.stars}>
        <motion.div initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.36, ease: [0.34, 1.56, 0.64, 1] }} className="unit-result-card" data-entrance>
          <ConfettiBurst />
          <Mascot expression="happy" size="var(--mascot-game-size)" />
          <h1 className="unit-result-title">복습 끝!</h1>
          <p className="unit-stars" role="img" aria-label={`별 ${String(finished.stars)}개`}>
            {[1, 2, 3].map((n) => (
              <StarIcon key={n} filled={n <= finished.stars} size={48} />
            ))}
          </p>
          <p className="unit-score" data-testid="review-score">
            한 번에 맞힌 문제 {finished.correct} / {finished.total}
          </p>
          <p className="unit-score" data-testid="review-left">
            {left > 0 ? `다시 볼 단어 ${String(left)}개` : '다시 볼 단어가 없어요'}
          </p>
        </motion.div>
        <div className="unit-actions">
          {left > 0 ? (
            <Button
              data-testid="review-again"
              onClick={() => {
                setFinished(null);
                setSeed(newSeed());
                setStage('quiz');
              }}
            >
              한 번 더
            </Button>
          ) : null}
          <Button variant={left > 0 ? 'secondary' : 'primary'} data-testid="review-home" onClick={() => { navigate(HOME_ROUTE); }}>
            홈으로
          </Button>
        </div>
      </main>
    );
  }

  return (
    <main className="unit" data-testid="review-screen" data-stage={stage}>
      <header className="unit-top">
        <IconButton icon="back" aria-label={stage === 'quiz' ? '그만하기' : '홈으로'} data-testid="review-back" onClick={() => { navigate(HOME_ROUTE); }} />
        <h1 className="unit-title">다시 볼 단어</h1>
      </header>
      {stage === 'intro' ? (
        questions.length === 0 ? (
          <section className="unit-wait" data-testid="review-empty">
            <Mascot expression="happy" size="var(--mascot-game-size)" />
            <p>다시 볼 단어가 없어요</p>
            <Button onClick={() => { navigate(HOME_ROUTE); }}>홈으로</Button>
          </section>
        ) : (
          <motion.section className="unit-intro" data-entrance initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }} aria-label="복습할 단어">
            <ul className="unit-words" data-testid="review-words">
              {(reviewIds ?? [])
                .map((id) => pool.find((w) => w.id === id))
                .filter((w): w is UnitWord => w !== undefined)
                .slice(0, questions.length)
                .map((w) => (
                  <li key={w.id} className="unit-word">
                    <span className="unit-word-en">{w.en}</span>
                    <span className="unit-word-ko">{w.ko}</span>
                  </li>
                ))}
            </ul>
            <p className="unit-hint" data-testid="review-note">단원 진도에는 영향이 없어요. 별은 받을 수 있어요.</p>
            <Button className="unit-start" data-testid="review-start" onClick={() => { setStage('quiz'); }}>
              <Icon name="play" size={24} />
              <span>복습 시작</span>
            </Button>
          </motion.section>
        )
      ) : (
        <ChoiceRound key={seed} questions={questions} onFinish={finish} />
      )}
    </main>
  );
}
