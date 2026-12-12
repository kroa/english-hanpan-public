import { usePress } from '../hooks/usePress';
import { Icon } from './Icon';
import './SpeakerButton.css';

interface SpeakerButtonProps {
  onPress: () => void;
  /** Changing this replays the sound-wave rings. */
  pulseKey: number;
  label?: string;
  /** Grey face, no press reaction (e.g. while the microphone records). */
  disabled?: boolean;
}

/** Big round mint button that plays the word. No effect sound: the word itself is the feedback. */
export function SpeakerButton({ onPress, pulseKey, label = '단어 듣기', disabled = false }: SpeakerButtonProps) {
  const { pressed, handlers } = usePress(disabled);
  return (
    <div className="speaker">
      {pulseKey > 0 ? (
        <span key={pulseKey} className="speaker-rings" aria-hidden="true" data-testid="speaker-rings">
          <span className="speaker-ring" />
          <span className="speaker-ring speaker-ring--late" />
        </span>
      ) : null}
      <button
        {...handlers}
        type="button"
        className="speaker-btn"
        aria-label={label}
        data-pressed={pressed ? 'true' : undefined}
        data-testid="speaker-button"
        disabled={disabled}
        onClick={onPress}
      >
        <span key={pulseKey} className="speaker-icon">
          <Icon name="sound" size={48} />
        </span>
      </button>
    </div>
  );
}
