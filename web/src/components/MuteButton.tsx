import { AnimatePresence, motion } from 'framer-motion';
import { useSound } from '../sound/soundContext';
import { Icon } from './Icon';
import { IconButton } from './IconButton';
import './MuteButton.css';

/** Speaker with a slash, drawn on the same 24px grid / stroke 2 as web/src/assets/icons/sound.svg. */
function SoundOffIcon() {
  return (
    <span className="icon icon--28" data-icon="sound-off" aria-hidden="true">
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M4 9h4l5-4v14l-5-4H4z" />
        <path d="M16.5 9.5l5 5M21.5 9.5l-5 5" />
      </svg>
    </span>
  );
}

/** Always-visible corner toggle. Fixed name "음소거"; aria-pressed=true means muted. */
export function MuteButton() {
  const { muted, setMuted, play } = useSound();
  return (
    <div className="mute-dock">
      <IconButton
        shape="circle"
        sound={null}
        aria-pressed={muted}
        aria-label="음소거"
        data-testid="mute-button"
        onClick={() => {
          const next = !muted;
          setMuted(next);
          if (!next) {
            play('tap');
          }
        }}
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={muted ? 'off' : 'on'}
            className="mute-icon"
            initial={{ scale: 0.7, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.7, opacity: 0 }}
            transition={{ duration: 0.16, ease: [0.34, 1.56, 0.64, 1] }}
          >
            {muted ? <SoundOffIcon /> : <Icon name="sound" size={28} />}
          </motion.span>
        </AnimatePresence>
      </IconButton>
    </div>
  );
}
