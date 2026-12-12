import { useCallback, useMemo, useState, type ReactNode } from 'react';
import type { Profile } from '../lib/profile';
import type { ProfileStore } from '../storage';
import { ProfileContext, type ProfileContextValue } from './profileContext';

/** Loads the saved profile synchronously (localStorage), so a reload goes straight to /home. */
export function ProfileProvider({ store, children }: { store: ProfileStore; children: ReactNode }) {
  const [profile, setProfile] = useState<Profile | null>(() => store.loadProfile());
  const persistProfile = useCallback((p: Profile) => store.saveProfile(p), [store]);
  const enterProfile = useCallback((p: Profile) => {
    setProfile(p);
  }, []);
  const value = useMemo<ProfileContextValue>(
    () => ({ profile, persistProfile, enterProfile }),
    [profile, persistProfile, enterProfile],
  );
  return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>;
}
