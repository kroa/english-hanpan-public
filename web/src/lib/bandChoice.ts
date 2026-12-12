/** The four buttons of the age band picker (T166b): elementary (then the grade buttons), middle, high, adult. Pure. */
import { isElementary, type AgeBand } from './ageBand';

export const BAND_CHOICES = ['elem', 'middle', 'high', 'adult'] as const;
export type BandChoice = (typeof BAND_CHOICES)[number];

export const BAND_CHOICE_LABEL: Readonly<Record<BandChoice, string>> = { elem: '초등', middle: '중학', high: '고등', adult: '성인' };

export const choiceOfBand = (band: AgeBand): BandChoice => (isElementary(band) ? 'elem' : (band as Exclude<AgeBand, `elem-${string}`>));

/** Plain name of a band for headings and questions ("초등" for any elementary grade). */
export const bandName = (band: AgeBand): string => BAND_CHOICE_LABEL[choiceOfBand(band)];
