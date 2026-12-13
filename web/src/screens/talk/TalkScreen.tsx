import { isElementary } from '../../lib/ageBand';
import { COURSE_SCENE_ID_PATTERN } from '../../data/talkSchema';
import { DEFAULT_GRADE, gradeToBand } from '../../lib/grade';
import { useEffect, useRef, useState } from 'react';
import { Button } from '../../components/Button';
import { Mascot } from '../../components/Mascot';
import type { Word } from '../../data/schema';
import type { TalkScene } from '../../data/talkSchema';
import { useRoute } from '../../hooks/useRoute';
import { isTalkAvailable } from '../../lib/access/talkOpen';
import { applyTalk } from '../../lib/learning';
import { createSeededRng } from '../../lib/random';
import { HOME_ROUTE } from '../../lib/route';
import type { TalkOutcome } from '../../lib/talk/scene';
import { useAppStore, useCourseTalkSource, usePackSource, useTalkSource } from '../dataContext';
import { useProfile } from '../profileContext';
import '../play/PlayScreen.css';
import { TalkPlay } from './TalkPlay';
import { TalkResult } from './TalkResult';

type Loaded =
  | { readonly status: 'loading' }
  | { readonly status: 'failed' }
  | { readonly status: 'ready'; readonly scene: TalkScene; readonly words: ReadonlyMap<string, Word> };

const newSeed = () => Math.floor(Math.random() * 2 ** 32);

/**
 * /talk/:sceneId (ADR 0010 6절): intro → turns → practice → result on the same URL.
 * Not a "play" (정책 결정): no daily-limit check and no usage count. A finished talk is saved once
 * (scene, stars, day only); a reload starts again. Nothing is sent anywhere.
 */
export default function TalkScreen({ sceneId }: { sceneId: string }) {
  const { profile } = useProfile();
  const store = useAppStore();
  const packs = usePackSource();
  const elementaryTalks = useTalkSource();
  const courseTalks = useCourseTalkSource();
  const isCourse = COURSE_SCENE_ID_PATTERN.test(sceneId);
  const talks = isCourse ? courseTalks : elementaryTalks;
  const { navigate } = useRoute();
  const band = gradeToBand(profile?.grade ?? DEFAULT_GRADE);
  const profileId = profile?.id ?? '';
  // A course scene is never opened for an elementary profile (ADR 0022 4절): same exit as a closed scene.
  const open = isTalkAvailable(sceneId) && !(isCourse && (!profile || isElementary(profile.ageBand)));

  const [loaded, setLoaded] = useState<Loaded>({ status: 'loading' });
  const [seed, setSeed] = useState(newSeed);
  const [finished, setFinished] = useState<TalkOutcome | null>(null);
  const savedSeeds = useRef(new Set<number>());

  useEffect(() => {
    if (!open) navigate(HOME_ROUTE, { replace: true });
  }, [open, navigate]);

  useEffect(() => {
    if (!open) return undefined;
    let alive = true;
    const packIds = packs.listPacks().map((p) => p.id);
    void Promise.all([talks.loadScene(sceneId), ...packIds.map((id) => packs.loadPack(id))]).then(([scene, ...rest]) => {
      if (!alive) return;
      if (!scene.ok) {
        setLoaded({ status: 'failed' });
        return;
      }
      const words = new Map<string, Word>();
      for (const r of rest) if (r.ok) for (const w of r.pack.words) words.set(w.id, w);
      setLoaded({ status: 'ready', scene: scene.scene, words });
    });
    return () => {
      alive = false;
    };
  }, [open, talks, packs, sceneId]);

  if (!profile || !open) return null;
  const home = () => {
    navigate(HOME_ROUTE);
  };

  if (loaded.status === 'loading') {
    return <main className="play-wait" data-testid="talk-loading" aria-busy="true" />;
  }
  if (loaded.status === 'failed') {
    return (
      <main className="play-wait" data-testid="talk-unavailable">
        <Mascot expression="surprised" size="var(--mascot-game-size)" />
        <p className="play-wait-note">이 대화는 지금 열 수 없어요</p>
        <Button onClick={home}>홈으로</Button>
      </main>
    );
  }

  if (finished) {
    return (
      <TalkResult
        outcome={finished}
        words={loaded.words}
        band={band}
        onHome={home}
        onAgain={() => {
          setFinished(null);
          setSeed(newSeed());
        }}
      />
    );
  }

  const finish = (outcome: TalkOutcome) => {
    if (savedSeeds.current.has(seed)) return;
    savedSeeds.current.add(seed);
    store.saveProgress(profileId, applyTalk(store.loadProgress(profileId), { sceneId, stars: outcome.stars }, new Date()));
    setFinished(outcome);
  };

  return (
    <div data-testid="talk-play" data-scene={sceneId}>
      <TalkPlay key={seed} scene={loaded.scene} band={band} rng={createSeededRng(seed)} onFinish={finish} onQuit={home} nickname={profile.nickname} />
    </div>
  );
}
