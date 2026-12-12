import { useCallback, useSyncExternalStore } from 'react';

/**
 * Wide landscape screens (tablet landscape, PC): the two-column layouts of T100
 * (docs/design/landscape-layout.md 2절 "W"). Same text as the CSS media queries.
 */
export const WIDE_LANDSCAPE = '(orientation: landscape) and (min-width: 900px)';

function mediaList(query: string): MediaQueryList | null {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(query) : null;
}

/** True while the media query matches; follows rotation and window resizes. False where matchMedia is missing. */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const list = mediaList(query);
      list?.addEventListener('change', onChange);
      return () => {
        list?.removeEventListener('change', onChange);
      };
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => mediaList(query)?.matches ?? false,
    () => false,
  );
}
