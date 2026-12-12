import { AnimatePresence, motion } from 'framer-motion';
import type { ReactNode } from 'react';
import { Icon } from '../../components/Icon';
import { usePress } from '../../hooks/usePress';
import { MAX_RECORD_MS, type RecorderFailure, type RecorderState } from '../../lib/recorder';
import { MIC_HELP_BUTTON, type VoiceTone } from '../../lib/voiceTone';
import './VoicePanel.css';

interface VoicePanelProps {
  tone: VoiceTone;
  state: RecorderState;
  /** Why the microphone path is off (only the class). */
  failure?: RecorderFailure | null;
  reduceMotion: boolean;
  /** Bumps when "했어요" was tapped too early: the record button hops (or just glows when reduced). */
  nudgeKey?: number;
  onRecord: () => void;
  onStop: () => void;
  onPlayMine: () => void;
  onRetry: () => void;
  /** "마이크 켜는 방법" (parent sheet), shown next to the quiet line after a failure. */
  onHelp?: () => void;
}

const RING_R = 41;
const RING_C = 2 * Math.PI * RING_R;

/** A pressable round/pill button with the shared squish (usePress). No effect sound: sound would be recorded. */
function PressButton({
  className,
  label,
  onPress,
  disabled = false,
  playing,
  nudge,
  testId,
  children,
}: {
  className: string;
  label?: string | undefined;
  onPress: () => void;
  disabled?: boolean;
  playing?: boolean;
  nudge?: number;
  testId: string;
  children: ReactNode;
}) {
  const { pressed, handlers } = usePress(disabled);
  return (
    <button
      {...handlers}
      type="button"
      className={className}
      aria-label={label}
      disabled={disabled}
      data-pressed={pressed ? 'true' : undefined}
      data-playing={playing ? 'true' : undefined}
      data-nudge={nudge ? String(nudge % 2) : undefined}
      data-testid={testId}
      onClick={(e) => {
        e.stopPropagation();
        onPress();
      }}
    >
      {children}
    </button>
  );
}

/**
 * 따라 말하기 녹음 영역 (speak-practice-screens.md 2-1 ③, 4·5·6절): fixed 120px, only the content changes.
 * The recording panel exists only while state is 'recording' (보안 정책: no recording without the sign).
 */
export function VoicePanel({ tone, state, failure = null, reduceMotion, nudgeKey = 0, onRecord, onStop, onPlayMine, onRetry, onHelp }: VoicePanelProps) {
  const fade = reduceMotion
    ? { initial: false as const, animate: { opacity: 1 }, exit: { opacity: 0, transition: { duration: 0 } } }
    : {
        initial: { opacity: 0 },
        animate: { opacity: 1, transition: { duration: 0.16 } },
        exit: { opacity: 0, transition: { duration: 0.16 } },
      };
  const view = state === 'playingMine' ? 'recorded' : state;

  return (
    <div className="voice-area" data-testid="voice-area" data-state={state}>
      <AnimatePresence initial={false}>
        {view === 'idle' || view === 'requesting' ? (
          <motion.div key="idle" className="voice-center" {...fade}>
            <PressButton
              className={`voice-record${tone.bigRecord ? ' voice-record--big' : ''}`}
              testId="voice-record"
              nudge={nudgeKey}
              disabled={state === 'requesting'}
              onPress={onRecord}
            >
              <span className="voice-record-icon">
                <Icon name="mic" size={tone.bigRecord ? 32 : 24} />
              </span>
              {state === 'requesting' ? '잠깐만요' : tone.recordLabel}
            </PressButton>
          </motion.div>
        ) : null}

        {view === 'recording' ? (
          <motion.div key="recording" className="voice-recording" data-testid="voice-recording" {...fade}>
            <span className="voice-stop-wrap">
              <span className="voice-halo" aria-hidden="true" />
              <svg className="voice-ring" viewBox="0 0 88 88" aria-hidden="true" data-testid="voice-ring">
                <circle className="voice-ring-track" cx="44" cy="44" r={RING_R} />
                <circle
                  className="voice-ring-fill"
                  cx="44"
                  cy="44"
                  r={RING_R}
                  style={{ strokeDasharray: RING_C, ['--ring-c' as string]: RING_C, animationDuration: `${String(MAX_RECORD_MS)}ms` }}
                />
              </svg>
              <PressButton className="voice-stop" label="녹음 멈추기" testId="voice-stop" onPress={onStop}>
                <Icon name="stop" size={28} />
              </PressButton>
            </span>
            <span className="voice-recording-text">
              <span className="voice-recording-title">
                <Icon name="mic-rec" />
                {tone.recordingTitle}
                <span className="voice-dot" aria-hidden="true" />
              </span>
              {tone.recordingNote ? <span className="voice-recording-note">{tone.recordingNote}</span> : null}
            </span>
          </motion.div>
        ) : null}

        {view === 'recorded' ? (
          <motion.div key="recorded" className="voice-center voice-replay" data-testid="voice-replay" {...fade}>
            <PressButton
              className="voice-mine"
              playing={state === 'playingMine'}
              label="내 목소리 듣기"
              testId="voice-mine"
              onPress={onPlayMine}
            >
              {state === 'playingMine' ? <span className="voice-mine-ring" aria-hidden="true" /> : null}
              <span className="voice-mine-icon" data-playing={state === 'playingMine' ? 'true' : undefined}>
                <Icon name="my-voice" size={32} />
              </span>
            </PressButton>
            <PressButton
              className={tone.retryPill ? 'voice-retry voice-retry--pill' : 'voice-retry'}
              label={tone.retryPill ? undefined : '다시 녹음'}
              testId="voice-retry"
              onPress={onRetry}
            >
              <Icon name="retry" />
              {tone.retryPill ? '다시 녹음' : null}
            </PressButton>
          </motion.div>
        ) : null}

        {view === 'unavailable' ? (
          <motion.div key="off" className="voice-fallback-wrap" {...fade}>
            <p className="voice-fallback" data-testid="voice-fallback">
              <Icon name="sound" size={20} />
              {tone.fallbackNote}
            </p>
            {onHelp && failure !== null && failure !== 'unsupported' ? (
              <PressButton className="voice-help" testId="voice-help" onPress={onHelp}>
                {MIC_HELP_BUTTON}
              </PressButton>
            ) : null}
          </motion.div>
        ) : null}
      </AnimatePresence>
      <p className="sr-only" aria-live="polite" data-testid="voice-live">
        {state === 'recording' ? '녹음 중' : state === 'recorded' || state === 'playingMine' ? '녹음 끝' : ''}
      </p>
    </div>
  );
}
