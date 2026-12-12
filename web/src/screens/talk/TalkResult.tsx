import { motion, useReducedMotion, type MotionProps } from 'framer-motion';
import { useEffect, useState } from 'react';
import { Button } from '../../components/Button';
import { Chip } from '../../components/Chip';
import { ConfettiBurst } from '../../components/ConfettiBurst';
import { Icon } from '../../components/Icon';
import { IconButton } from '../../components/IconButton';
import { Mascot } from '../../components/Mascot';
import { StarIcon } from '../../components/StarIcon';
import type { Word } from '../../data/schema';
import { GAME_TONE } from '../../lib/gameTone';
import type { GradeBand } from '../../lib/grade';
import { DEFAULT_SPEECH_RATE } from '../../lib/speech';
import type { TalkOutcome } from '../../lib/talk/scene';
import { TALK_TONE, talkResultConfetti } from '../../lib/talkTone';
import { useSound } from '../../sound/soundContext';
import { useSpeech } from '../../sound/speechContext';
import '../result/ResultScreen.css';
import './TalkResult.css';

interface TalkResultProps {
  outcome: TalkOutcome;
  /** Words of the whole data set, to show emoji / spelling / meaning on the chips. */
  words: ReadonlyMap<string, Word>;
  band: GradeBand;
  onAgain: () => void;
  onHome: () => void;
}

type Bezier = [number, number, number, number];
const SPRING: Bezier = [0.34, 1.56, 0.64, 1];
const OUT: Bezier = [0.22, 1, 0.36, 1];

/** End of a conversation (conversation-screens.md 5절): stars only, no score line, no price. */
export function TalkResult({ outcome, words, band, onAgain, onHome }: TalkResultProps) {
  const tone = TALK_TONE[band];
  const reduceMotion = useReducedMotion() ?? false;
  const { play } = useSound();
  const speech = useSpeech();
  const [instant, setInstant] = useState(reduceMotion);
  const { stars } = outcome;
  const confettiCount = talkResultConfetti(band, stars);
  const chipWords = outcome.wordIds.flatMap((id) => {
    const w = words.get(id);
    return w ? [w] : [];
  });

  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => {
      play(stars >= 2 ? 'celebrate' : 'correct');
    }, 320);
    return () => {
      window.clearTimeout(id);
    };
  }, [play, stars]);

  const at = (delay: number, from: Record<string, number>, ease: Bezier = OUT, duration = 0.28): MotionProps =>
    instant
      ? // a tap jumps to the final state (also mid-animation)
        { initial: false, animate: { opacity: 1, x: 0, y: 0, scale: 1 }, transition: { duration: 0 } }
      : {
          initial: { opacity: 0, ...from },
          animate: { opacity: 1, x: 0, y: 0, scale: 1 },
          transition: { duration, delay, ease },
        };

  return (
    <main
      className="result talk-result"
      data-testid="talk-result"
      data-stars={stars}
      onClick={() => {
        setInstant(true);
      }}
    >
      <div className="result-body">
        {/* Two columns on wide landscape screens (T100); display: contents in portrait, so nothing moves there. */}
        <div className="result-main">
          <motion.div className="result-mascot" {...at(0, { scale: 0.6 }, SPRING, 0.36)}>
            <motion.span
              className="result-mascot-jump"
              animate={!instant && stars === 3 ? { y: [0, -16, 0] } : {}}
              transition={{ duration: 0.5, delay: 0.36 }}
            >
              <Mascot expression={stars === 3 ? 'cheer' : 'happy'} size="var(--result-mascot)" />
            </motion.span>
          </motion.div>
          <motion.h1 className="result-title" {...at(0.2, { y: 12 })}>
            {GAME_TONE[band].resultTitle[stars]}
          </motion.h1>
          <div className="result-stars" role="img" aria-label={`별 3개 중 ${stars}개`} data-testid="talk-stars">
            {[0, 1, 2].map((i) =>
              i < stars ? (
                <motion.span key={i} className="result-star" data-filled="true" {...at(0.32 + i * 0.16, { scale: 0 }, SPRING)}>
                  <StarIcon filled size={72} />
                </motion.span>
              ) : (
                <span key={i} className="result-star result-star--empty" data-filled="false">
                  <StarIcon filled={false} size={72} />
                </span>
              ),
            )}
          </div>
          {!instant && confettiCount > 0 ? (
            <div className="result-confetti">
              <ConfettiBurst count={confettiCount} />
            </div>
          ) : null}
        </div>
        <div className="result-side">
          <motion.section className="result-words" data-testid="practiced-lines" {...at(1.1, { y: 16 }, SPRING)}>
            <h2 className="result-words-title">{tone.practicedTitle}</h2>
            <ul className="talk-result-lines">
              {outcome.practiceLines.map((line, i) => (
                <li key={i} className="talk-result-line" data-testid="practiced-line">
                  <IconButton
                    icon="sound"
                    aria-label={`${line.en} 듣기`}
                    sound={null}
                    className="talk-result-play"
                    onClick={(e) => {
                      e.stopPropagation();
                      void speech.speak(line.en, DEFAULT_SPEECH_RATE[band]);
                    }}
                  />
                  <span className="talk-result-line-text">
                    <span className="talk-result-en" lang="en">
                      {line.en}
                    </span>
                    {!tone.noKorean ? <span className="talk-result-ko">{line.ko}</span> : null}
                  </span>
                </li>
              ))}
            </ul>
          </motion.section>

          {chipWords.length > 0 ? (
            <motion.section className="result-words" data-testid="talk-words" {...at(1.18, { y: 16 }, SPRING)}>
              <h2 className="result-words-title">{tone.wordsTitle}</h2>
              {/* 정책 결정: no route opens a pack from a word yet, so the chips are display only (44px exception). */}
              <ul className="result-chips">
                {chipWords.map((w) => (
                  <Chip key={w.id} tone="known" emoji={w.emoji} word={w.word} meaning={tone.noKorean ? undefined : w.meaningKo} />
                ))}
              </ul>
            </motion.section>
          ) : null}
        </div>
      </div>

      <motion.div className="result-bar" {...at(1.3, { y: 24 })}>
        <div className="result-bar-inner">
          <Button className="result-primary" data-testid="talk-again" onClick={onAgain}>
            {tone.iconOnlyListen ? <Icon name="play" /> : null}다시 하기
          </Button>
          <Button variant="secondary" data-testid="talk-home" onClick={onHome}>
            홈으로
          </Button>
        </div>
      </motion.div>
    </main>
  );
}
