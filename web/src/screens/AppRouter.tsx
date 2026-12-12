import { AnimatePresence, motion } from 'framer-motion';
import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { useRoute } from '../hooks/useRoute';
import { DEFAULT_GRADE, type Grade } from '../lib/grade';
import { SCREEN_ENTER, SCREEN_EXIT, SCREEN_TRANSITION } from '../lib/motion';
import { resolveRoute, routeKey, routeToPath, type Route } from '../lib/route';
import { AppLayout } from './AppLayout';
import { isElementary } from '../lib/ageBand';
import { HomeScreen } from './home/HomeScreen';
import { TeenHome } from './home/TeenHome';
import { useProfile } from './profileContext';
import { SetupScreen } from './setup/SetupScreen';

const PlayScreen = lazy(() => import('./play/PlayScreen'));
const CourseMapScreen = lazy(() => import('./course/CourseMapScreen'));
const UnitScreen = lazy(() => import('./course/UnitScreen'));
const CourseReviewScreen = lazy(() => import('./course/CourseReviewScreen'));
const TalkScreen = lazy(() => import('./talk/TalkScreen'));
const StickerBookScreen = lazy(() => import('./stickers/StickerBookScreen'));
const ClosetScreen = lazy(() => import('./closet/ClosetScreen'));
const RoomScreen = lazy(() => import('./room/RoomScreen'));
const ParentScreen = lazy(() => import('./parent/ParentScreen'));
const SoundCheckScreen = lazy(() => import('./check/SoundCheckScreen'));
// Vite drops this branch from production builds, so no showcase code reaches dist/ (ADR 0009 3절).
const Showcase = import.meta.env.DEV ? lazy(() => import('../dev/Showcase')) : null;

function ScreenFrame({ children }: { children: ReactNode }) {
  return (
    <motion.div
      className="app-screen"
      initial={SCREEN_TRANSITION.initial}
      animate={{ ...SCREEN_TRANSITION.animate, transition: SCREEN_ENTER }}
      exit={{ ...SCREEN_TRANSITION.exit, transition: SCREEN_EXIT }}
    >
      {children}
    </motion.div>
  );
}

export function AppRouter() {
  const { route, pathname, navigate } = useRoute();
  const { profile } = useProfile();
  const [previewGrade, setPreviewGrade] = useState<Grade | null>(null);
  const resolved = resolveRoute(route, { hasProfile: profile !== null, dev: import.meta.env.DEV });

  // Guards and unknown paths: fix the URL without adding a history entry.
  useEffect(() => {
    if (routeToPath(resolved) !== pathname) {
      navigate(resolved, { replace: true });
    }
  }, [resolved, pathname, navigate]);

  const grade = profile ? profile.grade : (previewGrade ?? DEFAULT_GRADE);

  return (
    <AppLayout grade={grade} teen={profile !== null && !isElementary(profile.ageBand)}>
      <AnimatePresence mode="wait" initial={false}>
        <ScreenFrame key={routeKey(resolved)}>
          <Suspense fallback={null}>{renderScreen(resolved, setPreviewGrade)}</Suspense>
        </ScreenFrame>
      </AnimatePresence>
    </AppLayout>
  );
}

function renderScreen(route: Route, onGradePreview: (grade: Grade) => void): ReactNode {
  switch (route.name) {
    case 'start':
      return <SetupScreen onGradePreview={onGradePreview} />;
    case 'home':
      return <HomeRouter />;
    case 'stickers':
      return <StickerBookScreen />;
    case 'room':
      return <RoomScreen />;
    case 'closet':
      return <ClosetScreen />;
    case 'parent':
      return <ParentScreen />;
    case 'play':
      return <PlayScreen game={route.game} packId={route.packId} />;
    case 'courses':
      return <CourseMapScreen />;
    case 'course-review':
      return <CourseReviewScreen />;
    case 'unit':
      return <UnitScreen courseId={route.courseId} unitId={route.unitId} />;
    case 'talk':
      return <TalkScreen sceneId={route.sceneId} />;
    case 'dev-showcase':
      return Showcase ? <Showcase /> : null;
    case 'check-sound':
      return <SoundCheckScreen />;
  }
}

/** Elementary profiles keep the existing home; middle, high and adult profiles get the dashboard home (T166b). */
function HomeRouter() {
  const { profile } = useProfile();
  if (profile && !isElementary(profile.ageBand)) return <TeenHome profile={profile} />;
  return <HomeScreen />;
}
