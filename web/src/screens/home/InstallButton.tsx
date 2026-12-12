import { motion, useReducedMotion } from 'framer-motion';
import { useState } from 'react';
import { Icon } from '../../components/Icon';
import { useInstallPrompt } from '../../hooks/useInstallPrompt';
import { usePress } from '../../hooks/usePress';
import type { GradeBand } from '../../lib/grade';
import { INSTALL_LABEL } from '../../lib/installTone';
import { useSound } from '../../sound/soundContext';
import { InstallSheet } from './InstallSheet';
import './InstallButton.css';

/**
 * "앱으로 설치" at the very bottom of the home screen (install-button.md). A quiet flat button: it shows only
 * when the browser offers an install (or on iOS Safari, where it opens the how-to sheet), never inside the app.
 */
export function InstallButton({ band }: { band: GradeBand }) {
  const { mode, install } = useInstallPrompt();
  const { play } = useSound();
  const { pressed, handlers } = usePress(false);
  const reduce = useReducedMotion() ?? false;
  const [sheet, setSheet] = useState(false);
  if (mode === 'hidden') return null;
  const label = INSTALL_LABEL[band];
  return (
    <>
      <motion.div
        className="home-install"
        data-testid="install-wrap"
        initial={reduce ? { opacity: 0 } : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: 'easeOut' }}
      >
        <button
          {...handlers}
          type="button"
          className={`install-btn${label === null ? ' install-btn--icon' : ''}`}
          data-pressed={pressed ? 'true' : undefined}
          data-testid="install-button"
          aria-label={label ?? '앱으로 설치'}
          onClick={() => {
            play('tap');
            if (mode === 'ios') setSheet(true);
            else void install();
          }}
        >
          <Icon name="install" />
          {label === null ? null : <span className="install-btn-text">{label}</span>}
        </button>
      </motion.div>
      <InstallSheet
        open={sheet}
        band={band}
        onClose={() => {
          setSheet(false);
        }}
      />
    </>
  );
}
