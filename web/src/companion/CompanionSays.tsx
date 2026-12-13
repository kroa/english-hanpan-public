import { useContext } from 'react';
import { loadCompanionLines } from '../data/companion/companionSource';
import type { LineTrigger } from '../data/companion/companionSchema';
import { Icon } from '../components/Icon';
import { pickCompanionLine } from '../lib/companion/lines';
import { ProfileContext } from '../screens/profileContext';
import { SpeechContext } from '../sound/speechContext';
import './CompanionSays.css';

/**
 * One fixed, reviewed companion line (English + Korean) with a speak button. Renders nothing for elementary bands
 * (layer a: the line list is empty; layer c: the gate). Speech goes through the existing SpeechContext only.
 */
export function CompanionSays({ trigger, seed, className }: { readonly trigger: LineTrigger; readonly seed: number; readonly className?: string }) {
  const band = useContext(ProfileContext)?.profile?.ageBand;
  const speech = useContext(SpeechContext);
  if (band === undefined) return null;
  const line = pickCompanionLine(loadCompanionLines(band), band, trigger, seed);
  if (line === null) return null;
  return (
    <p className={`companion-says ${className ?? ''}`} data-testid="companion-says" data-line-id={line.id}>
      <span className="companion-says-text">
        <span lang="en" className="companion-says-en">{line.en}</span>
        <span className="companion-says-ko">{line.ko}</span>
      </span>
      {speech ? (
        <button
          type="button"
          className="companion-says-play"
          aria-label={`단짝 말 듣기: ${line.en}`}
          data-testid="companion-says-play"
          onClick={() => {
            void speech.speak(line.en);
          }}
        >
          <Icon name="sound" size={24} />
        </button>
      ) : null}
    </p>
  );
}
