/** The single gate for the companion dog (ADR 0019 5절): elementary profiles never see it. */
import { isElementary, type AgeBand } from '../ageBand';

export function companionVisible(band: AgeBand): boolean {
  return !isElementary(band);
}
