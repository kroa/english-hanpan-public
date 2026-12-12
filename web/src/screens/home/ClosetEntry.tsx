import { Icon } from '../../components/Icon';
import { usePress } from '../../hooks/usePress';
import { closetEntrySub, DECOR_TONE, ROOM_TONE } from '../../lib/decorTone';
import type { GradeBand } from '../../lib/grade';
import { useSound } from '../../sound/soundContext';
import '../../components/PackCard.css';
import './ClosetEntry.css';

interface ClosetEntryProps {
  band: GradeBand;
  /** Which place the card opens. */
  variant?: 'closet' | 'room';
  owned: number;
  total: number;
  /** A new item has not been looked at yet. */
  hasNew: boolean;
  onPress: () => void;
}

/** Home entry to the closet or the room: PackCard shape with an icon tile and a "새" dot (docs/adr/0014 6절). */
export function ClosetEntry({ band, variant = 'closet', owned, total, hasNew, onPress }: ClosetEntryProps) {
  const { play } = useSound();
  const { pressed, handlers } = usePress(false);
  const isRoom = variant === 'room';
  const title = isRoom ? ROOM_TONE[band].title : DECOR_TONE[band].title;
  const sub = isRoom ? null : closetEntrySub(band, owned, total);
  return (
    <button
      {...handlers}
      type="button"
      className="pack-card closet-entry"
      data-pressed={pressed ? 'true' : undefined}
      data-testid={isRoom ? 'room-entry' : 'closet-entry'}
      data-new={hasNew}
      onClick={() => {
        play('tap');
        onPress();
      }}
    >
      <span className="pack-card-tile" aria-hidden="true">
        <Icon name={isRoom ? 'room' : 'hanger'} size={32} />
      </span>
      <span className="pack-card-text">
        <span className="pack-card-title">
          {title}
          {hasNew ? <span className="sr-only">, 새 아이템 있음</span> : null}
        </span>
        {sub ? <span className="pack-card-sub">{sub}</span> : null}
      </span>
      <span className="pack-card-end">
        <Icon name="arrow" />
      </span>
      {hasNew ? <span className="closet-entry-dot" data-testid={isRoom ? 'room-entry-dot' : 'closet-entry-dot'} aria-hidden="true" /> : null}
    </button>
  );
}
