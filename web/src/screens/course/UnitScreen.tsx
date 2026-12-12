import { motion } from 'framer-motion';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '../../components/Button';
import { ConfettiBurst } from '../../components/ConfettiBurst';
import { Icon } from '../../components/Icon';
import { IconButton } from '../../components/IconButton';
import { Mascot } from '../../components/Mascot';
import { StarIcon } from '../../components/StarIcon';
import type { UnitDef } from '../../data/courseSchema';
import { SCENE_ID_PATTERN } from '../../data/talkSchema';
import { useRoute } from '../../hooks/useRoute';
import { canStartPlay, recordPlayFinished } from '../../lib/access/dailyPlays';
import { coursesForBand } from '../../lib/course/courseList';
import { buildCourseMap } from '../../lib/course/courseMap';
import { settleUnit } from '../../lib/course/settleUnit';
import { isUnitOpen, nextUnit } from '../../lib/course/unlock';
import { buildUnitQuestions } from '../../lib/game/choice';
import { roundOutcome, type QuestionResult, type RoundOutcome } from '../../lib/game/round';
import { starsToday } from '../../lib/learning';
import { createSeededRng } from '../../lib/random';
import { COURSES_ROUTE, HOME_ROUTE } from '../../lib/route';
import { useAppStore, useTalkSource } from '../dataContext';
import { LimitScreen } from '../limit/LimitScreen';
import { useProfile } from '../profileContext';
import { ChoiceRound } from './ChoiceRound';
import { COURSES, courseById, unitSource } from './courseSources';
import './UnitScreen.css';

type Loaded = { readonly status: 'loading' } | { readonly status: 'failed' } | { readonly status: 'ready'; readonly unit: UnitDef };
const newSeed = () => Math.floor(Math.random() * 2 ** 32);

/**
 * /course/:courseId/:unitId (T169): preview of the unit's words, one round of 4-choice questions, then the result.
 * A finished unit is saved once, from the event that ends the round (stars, day stat and courseDone in one save).
 */
export default function UnitScreen({ courseId, unitId }: { courseId: string; unitId: string }) {
  const { profile } = useProfile();
  const store = useAppStore();
  const talk = useTalkSource();
  const { navigate } = useRoute();
  const [loaded, setLoaded] = useState<Loaded>({ status: 'loading' });
  const [stage, setStage] = useState<'intro' | 'quiz' | 'result'>('intro');
  const [seed, setSeed] = useState(newSeed);
  const [limited, setLimited] = useState(false);
  const [finished, setFinished] = useState<{ outcome: RoundOutcome; best: number } | null>(null);
  const saved = useRef(new Set<number>());
  const course = courseById(courseId);
  const profileId = profile?.id ?? '';
  const done = profile ? (store.loadProgress(profileId).courseDone ?? {}) : {};
  const bandCourses = profile ? coursesForBand(profile.ageBand, COURSES) : [];
  const inBand = course !== undefined && bandCourses.some((c) => c.id === course.id);
  const allowed = course !== undefined && inBand && isUnitOpen(course, done, unitId);

  useEffect(() => {
    if (profile && !allowed && stage !== 'result') navigate(bandCourses.length === 0 ? HOME_ROUTE : COURSES_ROUTE, { replace: true });
    // bandCourses only changes with the profile
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, allowed, stage, navigate]);

  useEffect(() => {
    if (!allowed) return undefined;
    let alive = true;
    void unitSource.load(courseId, unitId).then((r) => {
      if (alive) setLoaded(r.ok ? { status: 'ready', unit: r.unit } : { status: 'failed' });
    });
    return () => {
      alive = false;
    };
  }, [allowed, courseId, unitId]);

  const unit = loaded.status === 'ready' ? loaded.unit : null;
  const questions = useMemo(() => (unit ? buildUnitQuestions(unit.words, unit.sentences, createSeededRng(seed)) : []), [unit, seed]);

  if (!profile || !course) return null;
  if (!allowed && stage !== 'result') return null;
  if (limited) {
    return <LimitScreen band="5-6" starsToday={starsToday(store.loadProgress(profileId), new Date())} onHome={() => { navigate(HOME_ROUTE); }} />;
  }
  if (loaded.status === 'failed') {
    return (
      <main className="unit-wait" data-testid="unit-unavailable">
        <Mascot expression="surprised" size="var(--mascot-game-size)" />
        <p>이 단원은 지금 열 수 없어요</p>
        <Button onClick={() => { navigate(COURSES_ROUTE); }}>코스 지도로</Button>
      </main>
    );
  }
  if (!unit) return <main className="unit-wait" data-testid="unit-loading" aria-busy="true" />;

  const finish = (results: readonly QuestionResult[]) => {
    if (saved.current.has(seed)) return;
    saved.current.add(seed);
    const now = new Date();
    const outcome = roundOutcome(results);
    const before = store.loadProgress(profileId);
    const after = settleUnit(before, courseId, unitId, outcome, now);
    store.saveProgress(profileId, after);
    store.saveUsage(profileId, recordPlayFinished(store.loadUsage(profileId), now));
    setFinished({ outcome, best: after.courseDone?.[courseId]?.[unitId] ?? outcome.stars });
    setStage('result');
  };
  const start = () => {
    if (!canStartPlay(store.loadUsage(profileId), new Date())) {
      setLimited(true);
      return;
    }
    setStage('quiz');
  };

  if (stage === 'result' && finished) {
    const progress = store.loadProgress(profileId);
    const view = buildCourseMap(course, progress.courseDone ?? {});
    const next = nextUnit(course, progress.courseDone ?? {});
    const nextNode = next && next.id !== unitId ? view.nodes.find((n) => n.id === next.id) : undefined;
    const { outcome } = finished;
    return (
      <main className="unit-result" data-testid="unit-result" data-stars={outcome.stars}>
        <motion.div initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.36, ease: [0.34, 1.56, 0.64, 1] }} className="unit-result-card" data-entrance>
          <ConfettiBurst />
          <Mascot expression="happy" size="var(--mascot-game-size)" />
          <h1 className="unit-result-title">{unit.title} 끝!</h1>
          <p className="unit-stars" role="img" aria-label={`별 ${String(outcome.stars)}개`}>
            {[1, 2, 3].map((n) => (
              <StarIcon key={n} filled={n <= outcome.stars} size={48} />
            ))}
          </p>
          <p className="unit-score" data-testid="unit-score">
            한 번에 맞힌 문제 {outcome.correct} / {outcome.total}
          </p>
        </motion.div>
        <div className="unit-actions">
          {nextNode ? (
            <Button
              data-testid="unit-next"
              onClick={() => {
                navigate({ name: 'unit', courseId, unitId: nextNode.id });
              }}
            >
              <span>다음 단원 · {nextNode.title}</span>
            </Button>
          ) : null}
          <Button
            variant={nextNode ? 'secondary' : 'primary'}
            data-testid="unit-again"
            onClick={() => {
              if (!canStartPlay(store.loadUsage(profileId), new Date())) {
                setLimited(true);
                return;
              }
              setFinished(null);
              setSeed(newSeed());
              setStage('quiz');
            }}
          >
            한 번 더
          </Button>
          <Button variant="secondary" data-testid="unit-to-map" onClick={() => { navigate(COURSES_ROUTE); }}>
            코스 지도로
          </Button>
        </div>
      </main>
    );
  }

  const talkId = unit.talkSceneId;
  const hasTalk = talkId !== undefined && SCENE_ID_PATTERN.test(talkId) && talk.listScenes().some((s) => s.id === talkId);

  return (
    <main className="unit" data-testid="unit-screen" data-unit={unitId} data-stage={stage}>
      <header className="unit-top">
        <IconButton
          icon="back"
          aria-label={stage === 'quiz' ? '그만하기' : '코스 지도로'}
          data-testid="unit-back"
          onClick={() => {
            navigate(COURSES_ROUTE);
          }}
        />
        <h1 className="unit-title">{unit.title}</h1>
      </header>
      {stage === 'intro' ? (
        <motion.section className="unit-intro" data-entrance initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }} aria-label="이번 단원 단어">
          <ul className="unit-words" data-testid="unit-words">
            {unit.words.map((w) => (
              <li key={w.id} className="unit-word">
                <span className="unit-word-en">{w.en}</span>
                <span className="unit-word-ko">{w.ko}</span>
                {w.exampleEn ? <span className="unit-word-ex">{w.exampleEn}</span> : null}
              </li>
            ))}
          </ul>
          <Button className="unit-start" data-testid="unit-start" onClick={start}>
            <Icon name="play" size={24} />
            <span>시작하기</span>
          </Button>
          {hasTalk && talkId ? (
            <Button
              variant="secondary"
              data-testid="unit-talk"
              onClick={() => {
                navigate({ name: 'talk', sceneId: talkId });
              }}
            >
              몽글과 대화하기
            </Button>
          ) : null}
        </motion.section>
      ) : (
        <ChoiceRound key={seed} questions={questions} onFinish={finish} />
      )}
    </main>
  );
}
