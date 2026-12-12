/** History API router (ADR 0009 1절): no library. popstate + our own navigations feed useSyncExternalStore. */
import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { parseRoute, routeToPath, type Route } from '../lib/route';

const NAVIGATE_EVENT = 'hanpan:navigate';

function subscribe(onChange: () => void): () => void {
  window.addEventListener('popstate', onChange);
  window.addEventListener(NAVIGATE_EVENT, onChange);
  return () => {
    window.removeEventListener('popstate', onChange);
    window.removeEventListener(NAVIGATE_EVENT, onChange);
  };
}

const getPathname = () => window.location.pathname;
const getServerPathname = () => '/';

export interface NavigateOptions {
  readonly replace?: boolean;
}

/** Goes to `route`. Does nothing when the URL is already that route's path. */
export function navigate(route: Route, options: NavigateOptions = {}): void {
  const path = routeToPath(route);
  if (path === window.location.pathname) return;
  if (options.replace) {
    window.history.replaceState(null, '', path);
  } else {
    window.history.pushState(null, '', path);
  }
  window.dispatchEvent(new Event(NAVIGATE_EVENT));
}

export function useRoute(): {
  route: Route;
  pathname: string;
  navigate: (route: Route, options?: NavigateOptions) => void;
} {
  const pathname = useSyncExternalStore(subscribe, getPathname, getServerPathname);
  const route = useMemo(() => parseRoute(pathname), [pathname]);
  const go = useCallback((next: Route, options?: NavigateOptions) => {
    navigate(next, options);
  }, []);
  return { route, pathname, navigate: go };
}
