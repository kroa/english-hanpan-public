import { createContext, useContext } from 'react';
import { createBundledCourseTalkSource, type CourseTalkSource } from '../data/courseTalkSource';
import type { PackSource } from '../data/source';
import type { TalkSource } from '../data/talkSource';
import type { AppStore } from '../storage';

/** Device store (progress, usage) for screens; provided once in App.tsx (ADR 0009 4절). */
export const StoreContext = createContext<AppStore | null>(null);
/** Word packs (ADR 0008 6절). */
export const PackSourceContext = createContext<PackSource | null>(null);
/** Conversation scenes (ADR 0010). */
export const TalkSourceContext = createContext<TalkSource | null>(null);

export function useAppStore(): AppStore {
  const value = useContext(StoreContext);
  if (!value) throw new Error('useAppStore must be used inside StoreContext');
  return value;
}

export function usePackSource(): PackSource {
  const value = useContext(PackSourceContext);
  if (!value) throw new Error('usePackSource must be used inside PackSourceContext');
  return value;
}

export function useTalkSource(): TalkSource {
  const value = useContext(TalkSourceContext);
  if (!value) throw new Error('useTalkSource must be used inside TalkSourceContext');
  return value;
}

/** Course conversation scenes (ADR 0022). Optional context for tests; the bundled source is the default. */
export const CourseTalkSourceContext = createContext<CourseTalkSource | null>(null);
let bundledCourseTalk: CourseTalkSource | undefined;

export function useCourseTalkSource(): CourseTalkSource {
  const value = useContext(CourseTalkSourceContext);
  if (value) return value;
  bundledCourseTalk ??= createBundledCourseTalkSource();
  return bundledCourseTalk;
}
