import { useCallback, useMemo, useState, type ReactNode } from 'react';
import type { AgeBand } from '../lib/ageBand';
import type { Profile } from '../lib/profile';
import type { ProfileStore } from '../storage';
import { ProfileContext, type ProfileContextValue } from './profileContext';

/** Loads the saved profile synchronously (localStorage), so a reload goes straight to /home. */
export function ProfileProvider({ store, children }: { store: ProfileStore; children: ReactNode }) {
  const [profile, setProfile] = useState<Profile | null>(() => store.loadProfile());
  const persistProfile = useCallback((p: Profile) => store.saveProfile(p), [store]);
  const createProfile = useCallback((p: Profile, parentConfirmed: boolean) => store.createProfile(p, parentConfirmed), [store]);
  const enterProfile = useCallback((p: Profile) => {
    setProfile(p);
  }, []);
  /** Parent screen only: the checked door to another age band. Makes the new profile current when it was saved. */
  const changeBand = useCallback(
    (ageBand: AgeBand, parentUnlocked: boolean) => {
      const result = store.changeAgeBand(ageBand, parentUnlocked);
      if (result.ok) setProfile(result.profile);
      return result;
    },
    [store],
  );
  const value = useMemo<ProfileContextValue>(
    () => ({ profile, persistProfile, createProfile, enterProfile, changeBand }),
    [profile, persistProfile, createProfile, enterProfile, changeBand],
  );
  return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>;
}
