import { usePress } from '../../hooks/usePress';
import { Icon } from '../../components/Icon';
import { Mascot } from '../../components/Mascot';
import { useSound } from '../../sound/soundContext';
import '../../components/PackCard.css';

interface TalkEntryProps {
  title: string;
  subtitle: string | null;
  onPress: () => void;
}

/** Home entry to 몽글과 상황 대화 (conversation-screens.md 1절): PackCard shape, mascot tile, arrow. */
export function TalkEntry({ title, subtitle, onPress }: TalkEntryProps) {
  const { play } = useSound();
  const { pressed, handlers } = usePress(false);
  return (
    <button
      {...handlers}
      type="button"
      className="pack-card talk-entry"
      data-pressed={pressed ? 'true' : undefined}
      data-testid="talk-entry"
      onClick={() => {
        play('tap');
        onPress();
      }}
    >
      <span className="pack-card-tile" aria-hidden="true">
        <Mascot expression="happy" size={44} />
      </span>
      <span className="pack-card-text">
        <span className="pack-card-title">{title}</span>
        {subtitle ? <span className="pack-card-sub">{subtitle}</span> : null}
      </span>
      <span className="pack-card-end">
        <Icon name="arrow" />
      </span>
    </button>
  );
}
