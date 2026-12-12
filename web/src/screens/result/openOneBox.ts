import { DECOR_CATALOG } from '../../data/decorSource';
import { STICKER_CATALOG } from '../../data/stickerSource';
import { grantDecor } from '../../lib/decor';
import type { GradeBand } from '../../lib/grade';
import { ownedCount } from '../../lib/stickers';
import type { AppStore } from '../../storage';
import { openBox } from '../../lib/treasure';
import type { BoxOpening } from './BoxDialog';

/**
 * Opens one saved box: loads the record, gives the next content (sticker or box decor item), saves once (ADR 0013 3절,
 * ADR 0016 1절). Boxes are saved as `pending` when a round ends, so a box left unopened is still on the home shelf.
 * A finished treasure set can unlock a decor item (ADR 0014 2절); it shows up only as the new-item dot, never as a card.
 */
export function openOneBox(store: AppStore, profileId: string, band: GradeBand, now: Date = new Date()): BoxOpening {
  const { progress, content } = openBox(store.loadProgress(profileId), STICKER_CATALOG, DECOR_CATALOG, now);
  store.saveProgress(profileId, grantDecor(progress, band, DECOR_CATALOG, now).progress);
  const total = STICKER_CATALOG.filter((d) => d.set === 'treasure').length;
  return { content, owned: ownedCount(progress, STICKER_CATALOG, 'treasure'), total };
}
