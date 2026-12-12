import { motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { Button } from '../../components/Button';
import { Icon } from '../../components/Icon';
import { IconButton } from '../../components/IconButton';
import { StarIcon } from '../../components/StarIcon';
import { useRoute } from '../../hooks/useRoute';
import { coursesForBand } from '../../lib/course/courseList';
import { buildCourseMap } from '../../lib/course/courseMap';
import { nextUnit } from '../../lib/course/unlock';
import { RISE_IN, RISE_IN_TIMING, STAGGER_S } from '../../lib/motion';
import { HOME_ROUTE } from '../../lib/route';
import { useAppStore } from '../dataContext';
import { useProfile } from '../profileContext';
import { COURSES } from './courseSources';
import './CourseMapScreen.css';

/**
 * 코스 지도 (T169). The course of the profile's band: units in order, locks, best stars and "이어서 하기".
 * Elementary profiles never see it: the route goes home (ADR 0021 4절). The map reads only `buildCourseMap`.
 */
export default function CourseMapScreen() {
  const { profile } = useProfile();
  const store = useAppStore();
  const { navigate } = useRoute();
  const courses = profile ? coursesForBand(profile.ageBand, COURSES) : [];
  const [pickedId, setPickedId] = useState<string | null>(null);
  const empty = courses.length === 0;

  useEffect(() => {
    if (empty) navigate(HOME_ROUTE, { replace: true });
  }, [empty, navigate]);

  const course = courses.find((c) => c.id === pickedId) ?? courses[0];
  if (!profile || !course) return null;
  const done = store.loadProgress(profile.id).courseDone ?? {};
  const view = buildCourseMap(course, done);
  const next = nextUnit(course, done);
  const review = next === null ? course.units[course.units.length - 1] : null;
  const target = next ?? review;
  const rise = (i: number) => ({ ...RISE_IN, transition: { ...RISE_IN_TIMING, delay: Math.min(i, 8) * STAGGER_S } });
  const open = (unitId: string) => {
    navigate({ name: 'unit', courseId: course.id, unitId });
  };

  return (
    <main className="cmap" data-testid="course-map" data-course={course.id}>
      <motion.header className="cmap-top" data-entrance {...rise(0)}>
        <IconButton
          icon="back"
          aria-label="홈으로"
          data-testid="course-back"
          onClick={() => {
            navigate(HOME_ROUTE);
          }}
        />
        <div className="cmap-heading">
          <h1 className="cmap-title">{view.title}</h1>
          <p className="cmap-count" data-testid="course-count">
            {view.doneCount} / {view.totalCount} 단원 완료
          </p>
        </div>
      </motion.header>

      {courses.length > 1 ? (
        <div className="cmap-chips" role="group" aria-label="코스 고르기">
          {courses.map((c) => (
            <button
              key={c.id}
              type="button"
              className="cmap-chip"
              aria-pressed={c.id === course.id}
              data-testid={`course-chip-${c.id}`}
              onClick={() => {
                setPickedId(c.id);
              }}
            >
              {c.title}
            </button>
          ))}
        </div>
      ) : null}

      {target ? (
        <motion.div className="cmap-continue" data-entrance {...rise(1)}>
          <Button
            className="cmap-continue-btn"
            data-testid="course-continue"
            onClick={() => {
              open(target.id);
            }}
          >
            <Icon name="play" size={24} />
            <span>{next ? `이어서 하기 · ${next.title}` : `복습하기 · ${target.title}`}</span>
          </Button>
        </motion.div>
      ) : null}

      <ol className="cmap-list" aria-label="단원 목록">
        {view.nodes.map((node, i) => {
          const locked = node.status === 'locked';
          return (
            <motion.li key={node.id} data-entrance {...rise(i + 2)}>
              <button
                type="button"
                className="cmap-node"
                data-testid="course-node"
                data-unit={node.id}
                data-status={node.status}
                data-next={node.isNext ? 'true' : undefined}
                aria-disabled={locked ? 'true' : undefined}
                onClick={() => {
                  if (!locked) open(node.id);
                }}
              >
                <span className="cmap-num" aria-hidden="true">
                  {node.status === 'done' ? <Icon name="check" size={24} /> : locked ? <Icon name="lock" size={24} /> : node.index + 1}
                </span>
                <span className="cmap-text">
                  <span className="cmap-node-title">{node.title}</span>
                  <span className="cmap-node-sub">{locked ? '앞 단원을 끝내면 열려요' : node.status === 'done' ? '다시 해도 좋아요' : '지금 할 수 있어요'}</span>
                  <span className="sr-only">{locked ? "잠김" : node.status === "done" ? `완료, 별 ${String(node.stars)}개` : "열림"}</span>
                </span>
                <span className="cmap-stars" aria-hidden="true" data-testid="node-stars" data-stars={node.stars}>
                  {[1, 2, 3].map((n) => (
                    <StarIcon key={n} filled={n <= node.stars} size={20} />
                  ))}
                </span>
              </button>
            </motion.li>
          );
        })}
      </ol>
    </main>
  );
}
