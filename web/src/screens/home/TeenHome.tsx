import { motion } from 'framer-motion';
import { Button } from '../../components/Button';
import { Icon } from '../../components/Icon';
import { IconButton } from '../../components/IconButton';
import { StarIcon } from '../../components/StarIcon';
import { useRoute } from '../../hooks/useRoute';
import { isPackOpen, todayPackId } from '../../lib/access/packs';
import { bandName } from '../../lib/bandChoice';
import { settingsEntryLabel } from '../../lib/selfSettings';
import { courseReviewCount, TEEN_DAILY_STAR_GOAL, TEEN_PACK_LIMIT } from '../../lib/teenHome';
import { GAME_FULL_NAMES } from '../../lib/game/gameNames';
import { playableGame } from '../../lib/game/gameIds';
import { levelFromStars, starsAtLevel } from '../../lib/level';
import { starsToday } from '../../lib/learning';
import type { Profile } from '../../lib/profile';
import { COURSES_ROUTE, COURSE_REVIEW_ROUTE, PARENT_ROUTE, ROOM_ROUTE, STICKERS_ROUTE } from '../../lib/route';
import { CompanionSays } from '../../companion/CompanionSays';
import { streakView, WEEKDAYS } from '../../lib/streak';
import { RISE_IN, RISE_IN_TIMING, STAGGER_S } from '../../lib/motion';
import { coursesForBand } from '../../lib/course/courseList';
import { nextUnit } from '../../lib/course/unlock';
import { COURSES } from '../course/courseSources';
import { useAppStore, useCourseTalkSource, usePackSource } from '../dataContext';
import './TeenHome.css';

/**
 * Home of the middle, high and adult profiles (T166b, docs/design/scandi-detail.md 3안 dashboard on `.theme-teen`):
 * today's goal, review, streak and "continue". "이어서 하기" opens the next unit of the band's course (T169); the word
 * packs stay below as extra practice.
 */
export function TeenHome({ profile }: { profile: Profile }) {
  const store = useAppStore();
  const packs = usePackSource();
  const { navigate } = useRoute();
  const progress = store.loadProgress(profile.id);
  const now = new Date();
  const grade = profile.grade;
  const stars = progress.stars;
  const level = levelFromStars(stars);
  const levelStart = starsAtLevel(level);
  const levelSpan = starsAtLevel(level + 1) - levelStart;
  const levelPct = Math.min(100, Math.round(((stars - levelStart) / levelSpan) * 100));
  const goalDone = Math.min(TEEN_DAILY_STAR_GOAL, starsToday(progress, now));
  const streak = streakView(progress.attendance, now);
  const review = courseReviewCount(progress);
  const list = packs.listPacks();
  const openPacks = list.filter((p) => isPackOpen(p.id, grade));
  // The upper elementary packs first (the nearest content to a middle, high or adult learner); the list stays short.
  const shownPacks = [...openPacks].sort((a, b) => b.grade - a.grade || a.order - b.order).slice(0, TEEN_PACK_LIMIT);
  const nextPack = todayPackId(progress.lastPackId, grade, undefined, list.filter((p) => p.grade === grade).map((p) => p.id));
  const resumePack = progress.lastPackId && openPacks.some((p) => p.id === progress.lastPackId) ? progress.lastPackId : nextPack;
  const game = playableGame(progress.game);
  const courses = coursesForBand(profile.ageBand, COURSES);
  const courseDone = progress.courseDone ?? {};
  const upNext = courses.map((c) => nextUnit(c, courseDone)).find((u) => u !== null) ?? null;
  // Conversation entry (ADR 0022): the scene of the unit "이어서 하기" points at, else the course's first scene.
  const courseTalks = useCourseTalkSource().listScenes();
  const talkScene = courseTalks.find((t) => t.unitId === upNext?.id) ?? courseTalks.find((t) => courses.some((c) => c.id === t.courseId));
  const rise = (i: number) => ({ ...RISE_IN, transition: { ...RISE_IN_TIMING, delay: i * STAGGER_S } });
  const play = (packId: string) => {
    navigate({ name: 'play', game, packId });
  };

  return (
    <main className="teen-home" data-testid="teen-home" data-band={profile.ageBand}>
      <motion.header className="teen-top" data-entrance {...rise(0)}>
        <div className="teen-hello">
          <p className="teen-band" data-testid="teen-band">
            {bandName(profile.ageBand)}
          </p>
          <h1 className="teen-name">{profile.nickname}</h1>
        </div>
        <div className="teen-top-actions">
          <IconButton
            icon="lock"
            data-testid="parent-entry"
            aria-label={settingsEntryLabel(profile.ageBand)}
            onClick={() => {
              navigate(PARENT_ROUTE);
            }}
          />
          <IconButton
            icon="sticker"
            data-testid="sticker-book-button"
            aria-label="스티커 도감"
            onClick={() => {
              navigate(STICKERS_ROUTE);
            }}
          />
        </div>
      </motion.header>

      <motion.section className="teen-card teen-level" data-entrance aria-labelledby="teen-level-title" {...rise(1)}>
        <h2 id="teen-level-title" className="sr-only">
          레벨
        </h2>
        <p className="teen-level-num" data-testid="teen-level">
          <span className="teen-label">레벨</span> {level}
        </p>
        <div
          className="teen-bar"
          role="progressbar"
          aria-label="다음 레벨까지"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={levelPct}
        >
          <span className="teen-bar-fill" style={{ transform: `scaleX(${levelPct / 100})` }} />
        </div>
        <p className="teen-level-note">
          <StarIcon filled size={18} /> <span data-testid="teen-stars">{stars}</span>
        </p>
      </motion.section>

      <div className="teen-grid">
        <motion.section className="teen-card teen-goal" data-entrance aria-labelledby="teen-goal-title" {...rise(2)}>
          <h2 id="teen-goal-title" className="teen-label">
            오늘 목표
          </h2>
          <p className="teen-big" data-testid="teen-goal">
            {goalDone} / {TEEN_DAILY_STAR_GOAL}
          </p>
          <p className="teen-sub">{goalDone >= TEEN_DAILY_STAR_GOAL ? '오늘 목표를 채웠어요' : '별 3개 = 한 판'}</p>
        </motion.section>

        <motion.section className="teen-card teen-review" data-entrance aria-labelledby="teen-review-title" {...rise(3)}>
          <h2 id="teen-review-title" className="teen-label">
            다시 볼 단어
          </h2>
          <p className="teen-big" data-testid="teen-review">
            {review}
          </p>
          <p className="teen-sub">{review > 0 ? '틀린 단어예요' : '아직 없어요'}</p>
          {review > 0 ? (
            <Button
              variant="secondary"
              data-testid="teen-review-start"
              onClick={() => {
                navigate(COURSE_REVIEW_ROUTE);
              }}
            >
              복습하기
            </Button>
          ) : null}
        </motion.section>
      </div>

      <motion.section className="teen-card teen-streak" data-entrance aria-labelledby="teen-streak-title" {...rise(4)}>
        <h2 id="teen-streak-title" className="teen-label">
          연속 출석
        </h2>
        <p className="teen-big" data-testid="teen-streak">
          {streak.streak}일
        </p>
        <ul className="teen-week" aria-label="이번 주 출석">
          {streak.cells.map((cell, i) => (
            <li key={WEEKDAYS[i]} className="teen-day" data-state={cell}>
              <span className="teen-day-dot" aria-hidden="true" />
              <span className="teen-day-name">{WEEKDAYS[i]}</span>
              <span className="sr-only">{cell === 'done' || cell === 'today-done' ? '출석' : '아직'}</span>
            </li>
          ))}
        </ul>
        {streak.streak >= 2 ? <CompanionSays trigger="attendance-streak" seed={streak.streak} /> : null}
      </motion.section>

      <motion.div className="teen-continue" data-entrance {...rise(5)}>
        <Button
          className="teen-continue-btn"
          data-testid="today-button"
          onClick={() => {
            const course = courses.find((c) => c.units.some((u) => u.id === upNext?.id));
            if (course && upNext) navigate({ name: 'unit', courseId: course.id, unitId: upNext.id });
            else if (courses.length > 0) navigate(COURSES_ROUTE);
            else play(resumePack);
          }}
        >
          <Icon name="play" size={24} />
          <span>{upNext ? `이어서 하기 · ${upNext.title}` : courses.length > 0 ? '코스 복습하기' : `이어서 하기 · ${GAME_FULL_NAMES[game]}`}</span>
        </Button>
      </motion.div>

      {courses.length > 0 ? (
        <motion.div className="teen-course-link" data-entrance {...rise(5)}>
          <Button
            variant="secondary"
            data-testid="course-entry"
            onClick={() => {
              navigate(COURSES_ROUTE);
            }}
          >
            <span>코스 지도 보기</span>
          </Button>
          {talkScene ? (
            <Button
              variant="secondary"
              data-testid="teen-talk-entry"
              onClick={() => {
                navigate({ name: 'talk', sceneId: talkScene.id });
              }}
            >
              <span>몽글과 회화 연습 · {talkScene.titleKo}</span>
            </Button>
          ) : null}
        </motion.div>
      ) : null}

      <motion.section className="teen-packs" data-entrance aria-labelledby="teen-packs-title" {...rise(6)}>
        <h2 id="teen-packs-title" className="teen-label">
          단어팩
        </h2>
        <ul className="teen-pack-list">
          {shownPacks.map((pack) => (
            <li key={pack.id}>
              <button
                type="button"
                className="teen-pack"
                data-testid="pack-card"
                data-locked="false"
                onClick={() => {
                  play(pack.id);
                }}
              >
                <span className="teen-pack-icon" aria-hidden="true">
                  {pack.icon}
                </span>
                <span className="teen-pack-title">{pack.titleKo}</span>
              </button>
            </li>
          ))}
        </ul>
        <Button
          variant="secondary"
          className="teen-room-btn"
          onClick={() => {
            navigate(ROOM_ROUTE);
          }}
        >
          내 방
        </Button>
      </motion.section>
    </main>
  );
}
