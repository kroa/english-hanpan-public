import { motion } from 'framer-motion';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { Button } from '../components/Button';
import { Card, type CardState } from '../components/Card';
import { GradeSwitcher } from './GradeSwitcher';
import type { IconName } from '../components/Icon';
import { IconButton } from '../components/IconButton';
import { InfoCard } from '../components/InfoCard';
import { Mascot, type MascotExpression } from '../components/Mascot';
import { ProgressBar } from '../components/ProgressBar';
import { RewardPopup } from '../components/RewardPopup';
import { StarCollector } from '../components/StarCollector';
import { DEFAULT_GRADE, gradeToBand, type GradeBand } from '../lib/grade';
import { SPRING_ENTER, STAGGER_S } from '../lib/motion';
import { stepProgress } from '../lib/progress';
import { useSound } from '../sound/soundContext';
import './showcase.css';

const EXPRESSIONS: readonly { id: MascotExpression; name: string }[] = [
  { id: 'default', name: '기본' },
  { id: 'happy', name: '기쁨' },
  { id: 'retry', name: '다시 해보자' },
  { id: 'think', name: '생각' },
  { id: 'surprised', name: '놀람' },
  { id: 'sleep', name: '졸림' },
];

const DEMO_CARDS: readonly { state: CardState; emoji: string; word: string }[] = [
  { state: 'idle', emoji: '🍎', word: 'apple' },
  { state: 'correct', emoji: '🐶', word: 'dog' },
  { state: 'retry', emoji: '☀️', word: 'sun' },
];

const DEMO_ICONS: readonly { icon: IconName; label: string }[] = [
  { icon: 'back', label: '뒤로' },
  { icon: 'home', label: '홈' },
  { icon: 'sound', label: '소리 듣기' },
  { icon: 'play', label: '시작' },
  { icon: 'arrow', label: '다음' },
  { icon: 'bulb', label: '힌트' },
  { icon: 'star', label: '별' },
  { icon: 'sticker', label: '스티커' },
  { icon: 'flame', label: '연속 출석' },
  { icon: 'family', label: '부모님' },
  { icon: 'plus', label: '추가' },
];

function Section({ id, title, index, children }: { id: string; title: string; index: number; children: ReactNode }) {
  return (
    <motion.section
      className="panel"
      aria-labelledby={`${id}-title`}
      data-section={id}
      initial={{ opacity: 0, y: 24, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ ...SPRING_ENTER, delay: index * STAGGER_S }}
    >
      <h2 id={`${id}-title`} className="panel-title">
        {title}
      </h2>
      {children}
    </motion.section>
  );
}

/** Design-system showcase. Dev server only: /dev/showcase (ADR 0009 3절). */
export default function Showcase() {
  const { play } = useSound();
  const [grade, setGrade] = useState<GradeBand>(gradeToBand(DEFAULT_GRADE));
  const [presses, setPresses] = useState(0);
  const [lastIcon, setLastIcon] = useState('없음');
  const [replay, setReplay] = useState<Record<CardState, number>>({ idle: 0, correct: 0, retry: 0 });
  const [progress, setProgress] = useState(20);
  const [rewardOpen, setRewardOpen] = useState(false);
  const rewardOpener = useRef<HTMLDivElement>(null);

  const closeReward = useCallback(() => {
    setRewardOpen(false);
    rewardOpener.current?.querySelector('button')?.focus();
  }, []);

  return (
    <main className="showcase">
      <header className="showcase-header">
        <h1 className="showcase-title">영어한판</h1>
        <p className="showcase-subtitle">디자인 시스템 쇼케이스</p>
        <GradeSwitcher value={grade} onChange={setGrade} />
      </header>

      <Section id="mascot" title="마스코트 몽글" index={0}>
        <ul className="mascot-grid">
          {EXPRESSIONS.map((e) => (
            <li key={e.id} className="mascot-tile">
              <Mascot expression={e.id} />
              <span className="mascot-name" aria-hidden="true">
                {e.name}
              </span>
            </li>
          ))}
        </ul>
      </Section>

      <Section id="buttons" title="버튼" index={1}>
        <div className="button-row">
          <Button
            onClick={() => {
              setPresses((n) => n + 1);
            }}
          >
            시작하기
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              setPresses((n) => n + 1);
            }}
          >
            다음에
          </Button>
          <Button
            variant="coral"
            onClick={() => {
              setPresses((n) => n + 1);
            }}
          >
            다시 볼 단어
          </Button>
          <Button
            variant="text"
            onClick={() => {
              setPresses((n) => n + 1);
            }}
          >
            건너뛰기
          </Button>
          <Button
            disabled
            onClick={() => {
              setPresses((n) => n + 1);
            }}
          >
            잠겨 있어요
          </Button>
        </div>
        <p className="panel-note" aria-live="polite">
          누른 횟수 <strong data-testid="press-count">{presses}</strong>
        </p>
      </Section>

      <Section id="icon-buttons" title="아이콘 버튼" index={2}>
        <ul className="icon-button-row">
          {DEMO_ICONS.map((d) => (
            <li key={d.icon}>
              <IconButton
                icon={d.icon}
                aria-label={d.label}
                onClick={() => {
                  setLastIcon(d.label);
                }}
              />
            </li>
          ))}
          <li>
            <IconButton icon="lock" aria-label="잠김" disabled />
          </li>
        </ul>
        <p className="panel-note" aria-live="polite">
          마지막으로 누른 아이콘 <strong data-testid="last-icon">{lastIcon}</strong>
        </p>
      </Section>

      <Section id="cards" title="카드" index={3}>
        <div className="card-grid">
          {DEMO_CARDS.map((c, i) => (
            <Card
              key={c.state}
              state={c.state}
              index={i}
              replayKey={replay[c.state]}
              onPress={() => {
                play(c.state === 'correct' ? 'correct' : c.state === 'retry' ? 'retry' : 'tap');
                setReplay((r) => ({ ...r, [c.state]: r[c.state] + 1 }));
              }}
            >
              <span className="card-emoji" aria-hidden="true">
                {c.emoji}
              </span>
              <span className="word" lang="en">
                {c.word}
              </span>
            </Card>
          ))}
        </div>
      </Section>

      <Section id="info-cards" title="정보 카드" index={4}>
        <div className="info-card-grid">
          <InfoCard label="내 레벨" value="Lv. 3" progress={{ value: 60, label: '다음 레벨까지' }} index={0}>
            다음 레벨까지 단어 <strong>8개</strong>
          </InfoCard>
          <InfoCard label="연속 출석" value="5일째" index={1}>
            최고 기록 <strong>12일</strong>
          </InfoCard>
        </div>
      </Section>

      <Section id="stars" title="별" index={5}>
        <StarCollector />
      </Section>

      <Section id="progress" title="진행 바" index={6}>
        <ProgressBar value={progress} label="학습 진행" />
        <p className="panel-note">
          <span data-testid="progress-value">{progress}</span>% 완료
        </p>
        <div className="button-row">
          <Button
            onClick={() => {
              setProgress((v) => stepProgress(v, 20));
            }}
          >
            20% 올리기
          </Button>
          <Button
            variant="secondary"
            onClick={() => {
              setProgress(0);
            }}
          >
            처음부터
          </Button>
        </div>
      </Section>

      <Section id="reward" title="보상 팝업" index={7}>
        <div className="button-row" ref={rewardOpener}>
          <Button
            sound="celebrate"
            onClick={() => {
              setRewardOpen(true);
            }}
          >
            보상 팝업 열기
          </Button>
        </div>
      </Section>

      <RewardPopup open={rewardOpen} onClose={closeReward} title="참 잘했어요!" />
    </main>
  );
}
