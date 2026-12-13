import { Companion } from '../../companion/Companion';
import { CompanionBed } from '../../companion/CompanionBed';
import type { CompanionExpression } from '../../companion/companionExpressions';
import { COMPANION_COPY } from '../../lib/companion/copy';
import { companionVisible } from '../../lib/companion/access';
import type { AgeBand } from '../../lib/ageBand';
import type { CompanionSpot } from '../../lib/companion/unlock';

/** Emoji worn per slot (already resolved to catalog entries by the room). */
export type CompanionWear = Readonly<Partial<Record<'head' | 'neck' | 'hand', string>>>;

/** The companion dog standing in the room at its fixed spot. Renders nothing for elementary bands (gate: companionVisible). */
export function RoomCompanion({
  band,
  spot,
  expression,
  wear = {},
}: {
  readonly band: AgeBand;
  readonly spot: CompanionSpot;
  readonly expression: CompanionExpression;
  readonly wear?: CompanionWear;
}) {
  if (!companionVisible(band) || spot === 'none') return null;
  const label = spot === 'beside' ? COMPANION_COPY.togetherLabel : COMPANION_COPY.bedLabel;
  return (
    <div className={`room-companion room-companion--${spot}`} data-testid="room-companion" data-spot={spot} data-expression={expression} aria-label={label} role="group">
      {spot === 'bed' ? <CompanionBed className="room-companion-bed" /> : null}
      <Companion expression={expression} size="100%" />
      {(['head', 'neck', 'hand'] as const).map((slot) =>
        wear[slot] ? (
          <span key={slot} className="room-companion-wear" data-slot={slot} aria-hidden="true">
            {wear[slot]}
          </span>
        ) : null,
      )}
    </div>
  );
}
