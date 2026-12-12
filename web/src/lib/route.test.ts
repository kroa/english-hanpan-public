import { describe, expect, it } from 'vitest';
import { needsCanonicalReplace, parseRoute, resolveRoute, routeKey, routeToPath, type Route } from './route';

const ROUTES: Route[] = [
  { name: 'start' },
  { name: 'home' },
  { name: 'stickers' },
  { name: 'closet' },
  { name: 'room' },
  { name: 'parent' },
  { name: 'play', game: 'listen', packId: 'g1-animals' },
  { name: 'play', game: 'listen', packId: 'g5-places-and-town' },
  { name: 'dev-showcase' },
  { name: 'check-sound' },
  { name: 'courses' },
  { name: 'course-review' },
  { name: 'unit', courseId: 'mid-basic', unitId: 'mb-u1-school' },
  { name: 'talk', sceneId: 'g3-hello' },
  { name: 'talk', sceneId: 'g6-at-the-park' },
];

describe('route', () => {
  it.each(ROUTES)('round-trips %o', (route) => {
    expect(parseRoute(routeToPath(route))).toEqual(route);
  });

  it('maps known paths', () => {
    expect(routeToPath({ name: 'start' })).toBe('/');
    expect(routeToPath({ name: 'home' })).toBe('/home');
    expect(routeToPath({ name: 'stickers' })).toBe('/stickers');
    expect(routeToPath({ name: 'closet' })).toBe('/closet');
    expect(routeToPath({ name: 'room' })).toBe('/room');
    expect(routeToPath({ name: 'parent' })).toBe('/parent');
    expect(routeToPath({ name: 'parent' })).toBe('/parent');
    expect(routeToPath({ name: 'dev-showcase' })).toBe('/dev/showcase');
    expect(parseRoute('/play/listen/g3-school')).toEqual({ name: 'play', game: 'listen', packId: 'g3-school' });
  });

  it.each([
    '/profiles',
    '/home/extra',
    '/stickers/first-game',
    '/HOME',
    '/play',
    '/play/listen',
    '/play/match/g1-animals',
    '/play/listen/animals',
    '/play/listen/b78-animals',
    '/play/listen/B12-animals',
    '/play/listen/g1-animals/more',
    '/play/listen/g1-',
    '/play/listen/..',
    '/dev',
    '/dev/other',
    '/some/deep/link',
    '/api/health',
    '/talk',
    '/talk/hello',
    '/talk/g7-hello',
    '/talk/g0-hello',
    '/talk/G3-hello',
    '/talk/g3-',
    '/talk/g3-hello/more',
  ])('sends invalid path %s to start', (path) => {
    expect(parseRoute(path)).toEqual({ name: 'start' });
    expect(needsCanonicalReplace(path)).toBe(true);
  });

  it('treats trailing and doubled slashes as the same route but asks for a canonical replace', () => {
    expect(parseRoute('/home/')).toEqual({ name: 'home' });
    expect(parseRoute('//home')).toEqual({ name: 'home' });
    expect(needsCanonicalReplace('/home/')).toBe(true);
    expect(needsCanonicalReplace('/home')).toBe(false);
    expect(needsCanonicalReplace('/')).toBe(false);
    expect(parseRoute('')).toEqual({ name: 'start' });
  });

  it('gives one transition key per screen', () => {
    expect(routeKey({ name: 'home' })).toBe('home');
    expect(routeKey({ name: 'play', game: 'listen', packId: 'g1-animals' })).toBe('play:listen:g1-animals');
    expect(routeKey({ name: 'talk', sceneId: 'g3-hello' })).toBe('talk:g3-hello');
  });
});

describe('resolveRoute', () => {
  const play: Route = { name: 'play', game: 'listen', packId: 'g1-animals' };
  it('sends a returning child straight home and a new one to setup', () => {
    expect(resolveRoute({ name: 'start' }, { hasProfile: true, dev: false })).toEqual({ name: 'home' });
    expect(resolveRoute({ name: 'start' }, { hasProfile: false, dev: false })).toEqual({ name: 'start' });
  });
  it('guards home and play behind the profile', () => {
    expect(resolveRoute({ name: 'home' }, { hasProfile: false, dev: true })).toEqual({ name: 'start' });
    expect(resolveRoute(play, { hasProfile: false, dev: true })).toEqual({ name: 'start' });
    expect(resolveRoute(play, { hasProfile: true, dev: false })).toEqual(play);
    const talk: Route = { name: 'talk', sceneId: 'g3-hello' };
    expect(resolveRoute(talk, { hasProfile: false, dev: false })).toEqual({ name: 'start' });
    expect(resolveRoute(talk, { hasProfile: true, dev: false })).toEqual(talk);
    expect(resolveRoute({ name: 'stickers' }, { hasProfile: false, dev: false })).toEqual({ name: 'start' });
    expect(resolveRoute({ name: 'stickers' }, { hasProfile: true, dev: false })).toEqual({ name: 'stickers' });
    expect(resolveRoute({ name: 'closet' }, { hasProfile: false, dev: false })).toEqual({ name: 'start' });
    expect(resolveRoute({ name: 'closet' }, { hasProfile: true, dev: false })).toEqual({ name: 'closet' });
    expect(resolveRoute({ name: 'room' }, { hasProfile: false, dev: false })).toEqual({ name: 'start' });
    expect(resolveRoute({ name: 'room' }, { hasProfile: true, dev: false })).toEqual({ name: 'room' });
  });
  it('/parent only needs a profile here: the gate is checked inside the screen (ADR 0015 5절)', () => {
    expect(resolveRoute({ name: 'parent' }, { hasProfile: false, dev: false })).toEqual({ name: 'start' });
    expect(resolveRoute({ name: 'parent' }, { hasProfile: true, dev: false })).toEqual({ name: 'parent' });
    expect(needsCanonicalReplace('/parent')).toBe(false);
    expect(needsCanonicalReplace('/parent/')).toBe(true);
  });
  it('/parent only needs a profile here: the gate is checked inside the screen (ADR 0015 5절)', () => {
    expect(resolveRoute({ name: 'parent' }, { hasProfile: false, dev: false })).toEqual({ name: 'start' });
    expect(resolveRoute({ name: 'parent' }, { hasProfile: true, dev: false })).toEqual({ name: 'parent' });
    expect(needsCanonicalReplace('/parent')).toBe(false);
    expect(needsCanonicalReplace('/parent/')).toBe(true);
  });
  it('course routes need a profile and reject malformed ids', () => {
    expect(resolveRoute({ name: 'courses' }, { hasProfile: false, dev: false })).toEqual({ name: 'start' });
    expect(resolveRoute({ name: 'unit', courseId: 'a', unitId: 'b' }, { hasProfile: true, dev: false })).toEqual({ name: 'unit', courseId: 'a', unitId: 'b' });
    expect(parseRoute('/course/Mid/u1')).toEqual({ name: 'start' });
    expect(parseRoute('/course/mid-basic')).toEqual({ name: 'start' });
    expect(parseRoute('/courses/x')).toEqual({ name: 'start' });
  });
  it('/check-sound opens in production with or without a profile', () => {
    expect(parseRoute('/check-sound')).toEqual({ name: 'check-sound' });
    for (const hasProfile of [false, true]) {
      expect(resolveRoute({ name: 'check-sound' }, { hasProfile, dev: false })).toEqual({ name: 'check-sound' });
    }
    expect(parseRoute('/check-sound/x')).toEqual({ name: 'start' });
  });

  it('opens the showcase only on the dev server, with or without a profile', () => {
    expect(resolveRoute({ name: 'dev-showcase' }, { hasProfile: false, dev: false })).toEqual({ name: 'start' });
    expect(resolveRoute({ name: 'dev-showcase' }, { hasProfile: true, dev: false })).toEqual({ name: 'home' });
    expect(resolveRoute({ name: 'dev-showcase' }, { hasProfile: false, dev: true })).toEqual({ name: 'dev-showcase' });
  });
});
