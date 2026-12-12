/** App routes (ADR 0009 section 1, team-lead decision 2026-11-22: one profile, no profile picker). Pure. */
import { PACK_ID_PATTERN } from '../data/schema';
import { COURSE_ID_PATTERN } from '../data/courseSchema';
import { SCENE_ID_PATTERN } from '../data/talkSchema';

import { GAME_IDS, isGameId, type GameId } from './game/gameIds';

export { GAME_IDS, isGameId, type GameId };

export type Route =
  | { readonly name: 'start' } // /  (first-run setup, or replace to /home)
  | { readonly name: 'home' } // /home
  | { readonly name: 'stickers' } // /stickers (스티커 도감, T16)
  | { readonly name: 'closet' } // /closet (몽글 옷장, ADR 0014)
  | { readonly name: 'room' } // /room (내 방, ADR 0014)
  | { readonly name: 'parent' } // /parent (부모 코너, ADR 0015: the gate is checked inside the screen, not here)
  | { readonly name: 'play'; readonly game: GameId; readonly packId: string } // /play/listen/b12-animals
  | { readonly name: 'talk'; readonly sceneId: string } // /talk/g3-hello (몽글과 상황 대화, ADR 0010)
  | { readonly name: 'courses' } // /courses (코스 지도: middle, high and adult profiles only; elementary goes home)
  | { readonly name: 'course-review' } // /course-review (다시 볼 단어 복습 한 판: middle, high and adult profiles)
  | { readonly name: 'unit'; readonly courseId: string; readonly unitId: string } // /course/mid-basic/mb-u1-school
  | { readonly name: 'dev-showcase' } // /dev/showcase (dev server only)
  | { readonly name: 'check-sound' }; // /check-sound: hidden pronunciation diagnosis (no link, no child data)

export const START_ROUTE: Route = { name: 'start' };
export const HOME_ROUTE: Route = { name: 'home' };
export const STICKERS_ROUTE: Route = { name: 'stickers' };
export const CLOSET_ROUTE: Route = { name: 'closet' };
export const ROOM_ROUTE: Route = { name: 'room' };
export const PARENT_ROUTE: Route = { name: 'parent' };
export const COURSES_ROUTE: Route = { name: 'courses' };
export const COURSE_REVIEW_ROUTE: Route = { name: 'course-review' };

/** Unknown paths and malformed segments map to the start route; the router then replaces the URL. */
export function parseRoute(pathname: string): Route {
  const parts = pathname.split('/').filter((p) => p !== '');
  const [first, second, third] = parts;
  if (parts.length === 0) return START_ROUTE;
  if (parts.length === 1 && first === 'home') return HOME_ROUTE;
  if (parts.length === 1 && first === 'stickers') return STICKERS_ROUTE;
  if (parts.length === 1 && first === 'closet') return CLOSET_ROUTE;
  if (parts.length === 1 && first === 'room') return ROOM_ROUTE;
  if (parts.length === 1 && first === 'parent') return PARENT_ROUTE;
  if (parts.length === 1 && first === 'courses') return COURSES_ROUTE;
  if (parts.length === 1 && first === 'course-review') return COURSE_REVIEW_ROUTE;
  if (parts.length === 3 && first === 'course' && second !== undefined && third !== undefined && COURSE_ID_PATTERN.test(second) && COURSE_ID_PATTERN.test(third)) {
    return { name: 'unit', courseId: second, unitId: third };
  }
  if (parts.length === 1 && first === 'check-sound') return { name: 'check-sound' };
  if (parts.length === 2 && first === 'dev' && second === 'showcase') return { name: 'dev-showcase' };
  if (parts.length === 2 && first === 'talk' && second !== undefined && SCENE_ID_PATTERN.test(second)) {
    return { name: 'talk', sceneId: second };
  }
  if (parts.length === 3 && first === 'play' && second !== undefined && third !== undefined) {
    if (isGameId(second) && PACK_ID_PATTERN.test(third)) {
      return { name: 'play', game: second, packId: third };
    }
  }
  return START_ROUTE;
}

export function routeToPath(route: Route): string {
  switch (route.name) {
    case 'start':
      return '/';
    case 'home':
      return '/home';
    case 'stickers':
      return '/stickers';
    case 'closet':
      return '/closet';
    case 'room':
      return '/room';
    case 'parent':
      return '/parent';
    case 'play':
      return `/play/${route.game}/${route.packId}`;
    case 'talk':
      return `/talk/${route.sceneId}`;
    case 'courses':
      return '/courses';
    case 'course-review':
      return '/course-review';
    case 'unit':
      return `/course/${route.courseId}/${route.unitId}`;
    case 'dev-showcase':
      return '/dev/showcase';
    case 'check-sound':
      return '/check-sound';
  }
}

/** True when the URL is not the canonical spelling of its route (unknown path, trailing slash...). */
export function needsCanonicalReplace(pathname: string): boolean {
  return routeToPath(parseRoute(pathname)) !== pathname;
}

/** Stable key for screen transitions: one key per screen, not per URL detail. */
export function routeKey(route: Route): string {
  if (route.name === 'play') return `play:${route.game}:${route.packId}`;
  if (route.name === 'unit') return `unit:${route.courseId}:${route.unitId}`;
  return route.name === 'talk' ? `talk:${route.sceneId}` : route.name;
}

/**
 * Where the app actually goes for `route` (guards, ADR 0009 + team-lead decision):
 * `/` with a profile → home; home/stickers/closet/room/parent/play/talk without a profile → `/` (the parent gate is not a guard here: ADR 0015 5절); the showcase exists only on the dev server;
 * /check-sound always opens.
 */
export function resolveRoute(route: Route, context: { hasProfile: boolean; dev: boolean }): Route {
  switch (route.name) {
    case 'start':
      return context.hasProfile ? HOME_ROUTE : route;
    case 'home':
    case 'stickers':
    case 'closet':
    case 'room':
    case 'parent':
    case 'play':
    case 'talk':
    case 'courses':
    case 'course-review':
    case 'unit':
      return context.hasProfile ? route : START_ROUTE;
    case 'dev-showcase':
      return context.dev ? route : resolveRoute(START_ROUTE, context);
    case 'check-sound':
      // Open with or without a profile: it reads nothing about the child.
      return route;
  }
}
