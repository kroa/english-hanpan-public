import { BAND_CHOICES, BAND_CHOICE_LABEL, type BandChoice } from '../../lib/bandChoice';
import { useSound } from '../../sound/soundContext';
import './BandPicker.css';

interface BandPickerProps {
  value: BandChoice;
  onChange: (choice: BandChoice) => void;
  labelledBy: string;
}

/** Four plain buttons (aria-pressed). The elementary grade radios stay the only radios on the setup card. */
export function BandPicker({ value, onChange, labelledBy }: BandPickerProps) {
  const { play } = useSound();
  return (
    <div className="band-options" role="group" aria-labelledby={labelledBy} data-testid="band-picker">
      {BAND_CHOICES.map((choice) => (
        <button
          key={choice}
          type="button"
          className="band-option"
          data-band-option={choice}
          aria-pressed={choice === value}
          onClick={() => {
            if (choice === value) return;
            play('tap');
            onChange(choice);
          }}
        >
          {BAND_CHOICE_LABEL[choice]}
        </button>
      ))}
    </div>
  );
}
