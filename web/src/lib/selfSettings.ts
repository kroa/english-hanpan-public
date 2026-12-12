/**
 * Adult profiles run their own settings (no parent password or question, T-self): the screen the others know as the parent
 * corner is "내 설정" for them. Middle and high school profiles keep the parent check. Pure.
 */
import type { AgeBand } from './ageBand';

export const isSelfSettings = (band: AgeBand): boolean => band === 'adult';

export const settingsTitle = (band: AgeBand): string => (isSelfSettings(band) ? '내 설정' : '부모님 코너');
export const settingsEntryLabel = (band: AgeBand): string => (isSelfSettings(band) ? '내 설정' : '부모님');
