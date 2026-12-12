import { createContext, useContext } from 'react';
import type { Profile } from '../lib/profile';
import type { AgeBand } from '../lib/ageBand';
import type { ChangeBandResult, SaveResult } from '../storage';

export interface ProfileContextValue {
  /** The current (only) child profile; null until first-run setup is done. Kept in memory. */
  readonly profile: Profile | null;
  /** Writes the profile to the device without making it current yet (setup shows a welcome first). */
  readonly persistProfile: (profile: Profile) => SaveResult;
  /** Writes a NEW profile (first-run setup) through the rule check: see `ProfileStore.createProfile`. */
  readonly createProfile: (profile: Profile, parentConfirmed: boolean) => SaveResult;
  /** Makes a profile current. The router then moves on to /home. */
  readonly enterProfile: (profile: Profile) => void;
  /** Changes the age band through the rule check (T166b). Only the unlocked parent screen passes `true`. */
  readonly changeBand: (ageBand: AgeBand, parentUnlocked: boolean) => ChangeBandResult;
}

export const ProfileContext = createContext<ProfileContextValue | null>(null);

export function useProfile(): ProfileContextValue {
  const value = useContext(ProfileContext);
  if (!value) throw new Error('useProfile must be used inside ProfileProvider');
  return value;
}
