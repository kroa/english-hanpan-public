import { motion } from 'framer-motion';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '../../components/Button';
import { useRoute } from '../../hooks/useRoute';
import { RISE_IN, RISE_IN_TIMING, STAGGER_S } from '../../lib/motion';
import {
  LATENCY_TESTS,
  VERDICT_TEXT,
  formatLatency,
  logLine,
  pushLatency,
  summarizeVoices,
  voiceVerdict,
  type LatencyKey,
} from '../../lib/soundCheck';
import {
  DEFAULT_SPEECH_RATE,
  SPEECH_LANG,
  createBrowserSpeaker,
  detectBrowserEnv,
  voiceLabel,
  type Speaker,
  type VoiceLike,
} from '../../lib/speech';
import { useSound } from '../../sound/soundContext';
import './SoundCheckScreen.css';

/** Fixed, reviewed test sentence (never anything typed). */
const TEST_TEXT = 'Hello! This is a sound check.';

type Mode = 'voice' | 'lang' | 'cancel-then-speak';

function realSynth(): SpeechSynthesis | null {
  try {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
    // Can be undefined at runtime (some WebViews, tests) although the DOM type says otherwise.
    const s = window.speechSynthesis as unknown;
    return s ? (s as SpeechSynthesis) : null;
  } catch {
    return null;
  }
}

/** Device facts only (no child data): CSS size, visual viewport, pixel ratio, physical screen, orientation. */
function readScreenInfo(): string {
  try {
    const vv = window.visualViewport;
    const visual = vv ? `${String(Math.round(vv.width))}×${String(Math.round(vv.height))}` : '없음';
    const dpr = Math.round(window.devicePixelRatio * 100) / 100;
    const orientation = window.innerWidth > window.innerHeight ? '가로' : '세로';
    return (
      `창 ${String(window.innerWidth)}×${String(window.innerHeight)} · 보이는 영역 ${visual}` +
      ` · 배율 ${String(dpr)} · 화면 ${String(window.screen.width)}×${String(window.screen.height)} · ${orientation}`
    );
  } catch {
    return '알 수 없음';
  }
}

/**
 * Hidden pronunciation diagnosis: /check-sound (no link anywhere in the app).
 * Shows only browser facts (speechSynthesis, voice list, engine events) so the team can tell a code bug from
 * a phone without English TTS. Reads no profile or learning data, stores nothing, sends nothing.
 */
export default function SoundCheckScreen() {
  const { navigate } = useRoute();
  const { play } = useSound();
  const synth = realSynth();
  const [env] = useState(() => detectBrowserEnv());
  const [screenInfo, setScreenInfo] = useState(readScreenInfo);
  useEffect(() => {
    const update = () => {
      setScreenInfo(readScreenInfo());
    };
    window.addEventListener('resize', update);
    window.visualViewport?.addEventListener('resize', update);
    return () => {
      window.removeEventListener('resize', update);
      window.visualViewport?.removeEventListener('resize', update);
    };
  }, []);
  const supported = synth !== null && typeof window.SpeechSynthesisUtterance === 'function';
  const [voices, setVoices] = useState<readonly VoiceLike[]>(() => {
    try {
      return synth?.getVoices() ?? [];
    } catch {
      return [];
    }
  });
  const [log, setLog] = useState<string[]>([]);
  const tapAt = useRef(0);
  /** Keep the utterance referenced so Chrome does not collect it and drop its events. */
  const held = useRef<SpeechSynthesisUtterance | null>(null);
  const add = useCallback((event: string, detail?: string) => {
    const line = logLine(performance.now() - tapAt.current, event, detail);
    setLog((l) => [line, ...l].slice(0, 40));
  }, []);
  // The game's speaker, traced: which English voice it tried, what the engine answered, and the verdict.
  const [lastVoice, setLastVoice] = useState<string | null>(null);
  const speakerRef = useRef<Speaker | null>(null);
  // T117: speak() call -> first 'start' of the game's speaker (same createSpeaker path and talk rate as the app).
  const pendingLatency = useRef<{ key: LatencyKey; at: number } | null>(null);
  const [latency, setLatency] = useState<Partial<Record<LatencyKey, number[]>>>({});
  useEffect(() => {
    const speaker = createBrowserSpeaker((event, detail) => {
      const pending = pendingLatency.current;
      if (event === 'start' && pending) {
        pendingLatency.current = null;
        const ms = performance.now() - pending.at;
        setLatency((l) => ({ ...l, [pending.key]: pushLatency(l[pending.key] ?? [], ms) }));
      }
      if (event === 'speak' && detail) setLastVoice(detail);
      add(`게임 ${event}`, detail);
    });
    speakerRef.current = speaker;
    return () => {
      speaker.cancel();
    };
  }, [add]);

  const reload = useCallback(() => {
    try {
      setVoices(synth?.getVoices() ?? []);
    } catch {
      setVoices([]);
    }
  }, [synth]);

  useEffect(() => {
    if (!synth) return;
    const onChange = () => {
      add('voiceschanged', `${String(synth.getVoices().length)}개`);
      reload();
    };
    synth.addEventListener('voiceschanged', onChange);
    return () => {
      synth.removeEventListener('voiceschanged', onChange);
    };
  }, [synth, add, reload]);

  const summary = summarizeVoices(voices);
  const verdict = voiceVerdict(supported, summary);

  const rawTest = (mode: Mode) => {
    tapAt.current = performance.now();
    if (!synth || !supported) {
      add('speechSynthesis 없음');
      return;
    }
    const u = new window.SpeechSynthesisUtterance(TEST_TEXT);
    u.lang = SPEECH_LANG;
    const real = synth.getVoices();
    const picked = mode === 'lang' ? null : summarizeVoices(real).picked;
    if (picked) u.voice = picked as SpeechSynthesisVoice;
    // Without a voice the engine uses its default voice, which may not be English (e.g. Microsoft Heami).
    const fallback = real.find((v) => v.default) ?? null;
    const used = picked ? voiceLabel(picked) : `lang ${SPEECH_LANG}만 → 기본 음성 ${fallback ? voiceLabel(fallback) : '알 수 없음'}`;
    u.onstart = () => {
      add('start');
    };
    u.onend = () => {
      add('end');
    };
    u.onerror = (e) => {
      add('error', e.error);
    };
    held.current = u;
    add(
      'speak 호출',
      `${mode === 'cancel-then-speak' ? 'cancel 직후, ' : ''}${used}` +
        ` · speaking=${String(synth.speaking)} pending=${String(synth.pending)} paused=${String(synth.paused)}`,
    );
    if (mode === 'cancel-then-speak') synth.cancel();
    synth.speak(u);
  };

  const appTest = () => {
    tapAt.current = performance.now();
    add('게임 방식 재생');
    void speakerRef.current?.speak('apple');
  };

  const latencyTest = useCallback(
    (key: LatencyKey, text: string) => {
      tapAt.current = performance.now();
      pendingLatency.current = { key, at: tapAt.current };
      add('시간 재기', text);
      void speakerRef.current?.speak(text, DEFAULT_SPEECH_RATE['3-4']);
    },
    [add],
  );

  const rise = (i: number) => ({ ...RISE_IN, transition: { ...RISE_IN_TIMING, delay: i * STAGGER_S } });

  return (
    <main className="check" data-testid="sound-check">
      <motion.h1 className="check-title" {...rise(0)}>
        소리 점검
      </motion.h1>

      <motion.section className="check-card" aria-labelledby="check-state" {...rise(1)}>
        <h2 id="check-state" className="check-heading">
          이 기기 상태
        </h2>
        <p className="check-verdict" data-testid="check-verdict">
          {VERDICT_TEXT[verdict]}
        </p>
        <dl className="check-facts">
          <dt>기기</dt>
          <dd data-testid="check-env">
            {env.mobile ? '휴대폰·태블릿' : 'PC'}
            {env.brave ? ' · Brave' : ''}
          </dd>
          <dt>화면 크기</dt>
          <dd data-testid="check-screen">{screenInfo}</dd>
          <dt>발음 기능</dt>
          <dd data-testid="check-supported">{supported ? '있음' : '없음'}</dd>
          <dt>음성 수</dt>
          <dd data-testid="check-voice-count">{summary.total}개</dd>
          <dt>영어 음성</dt>
          <dd data-testid="check-english-count">{summary.english.length}개</dd>
          <dt>게임이 쓸 음성</dt>
          <dd>{summary.picked ? `${summary.picked.name} (${summary.picked.lang})` : '없음'}</dd>
          <dt>마지막에 읽은 음성</dt>
          <dd data-testid="check-last-voice">{lastVoice ?? '아직 없음'}</dd>
          <dt>언어</dt>
          <dd>{summary.languages.map((l) => `${l.lang} ×${String(l.count)}`).join(', ') || '없음'}</dd>
        </dl>
        {summary.english.length > 0 ? (
          <ul className="check-voices" data-testid="check-english-voices">
            {summary.english.map((v) => (
              <li key={`${v.name}-${v.lang}`}>
                <span className="check-voice-name">{v.name}</span>
                <span className="check-voice-meta">
                  {v.lang} · {v.localService ? '기기 안' : '인터넷'}
                  {v.default ? ' · 기본' : ''}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
        <Button variant="secondary" onClick={reload} data-testid="check-reload">
          목록 다시 읽기
        </Button>
      </motion.section>

      <motion.section className="check-card" aria-labelledby="check-tests" {...rise(2)}>
        <h2 id="check-tests" className="check-heading">
          들어 보기
        </h2>
        <div className="check-buttons">
          <Button
            sound={null}
            onClick={() => {
              rawTest('voice');
            }}
            data-testid="check-speak-voice"
          >
            영어 음성으로 듣기
          </Button>
          <Button
            variant="secondary"
            sound={null}
            onClick={() => {
              rawTest('lang');
            }}
            data-testid="check-speak-lang"
            aria-describedby="check-lang-note"
          >
            언어만 지정해 듣기
          </Button>
          <p id="check-lang-note" className="check-note" data-testid="check-lang-note">
            기본 음성이 영어가 아니면 한국어식 발음이 날 수 있어요. 게임은 이 방식을 쓰지 않아요.
          </p>
          <Button variant="secondary" sound={null} onClick={appTest} data-testid="check-speak-app">
            게임 방식으로 듣기
          </Button>
          <Button
            variant="secondary"
            sound={null}
            onClick={() => {
              rawTest('cancel-then-speak');
            }}
            data-testid="check-speak-cancel"
          >
            멈춤 직후 듣기
          </Button>
          <Button
            variant="secondary"
            sound={null}
            onClick={() => {
              play('correct');
            }}
            data-testid="check-effect"
          >
            효과음 듣기
          </Button>
        </div>
        <h3 className="check-subheading">재생 시작 시간 재기</h3>
        <p className="check-note" data-testid="check-latency-note">
          누른 순간부터 소리가 시작될 때까지 걸린 시간이에요. 회화와 같은 속도로, 게임과 같은 방식으로 읽어요.
        </p>
        <div className="check-latency" data-testid="check-latency">
          {LATENCY_TESTS.map((t) => {
            const list = latency[t.key] ?? [];
            return (
              <div className="check-latency-item" key={t.key}>
                <Button
                  variant="secondary"
                  sound={null}
                  onClick={() => {
                    latencyTest(t.key, t.text);
                  }}
                  data-testid={`check-latency-${t.key}`}
                >
                  {t.label} 재기
                </Button>
                <p className="check-latency-text" lang="en">
                  {t.text}
                </p>
                <p className="check-latency-ms" data-testid={`check-latency-${t.key}-ms`} aria-live="polite">
                  {formatLatency(list[0])}
                </p>
                <p className="check-latency-history" data-testid={`check-latency-${t.key}-history`}>
                  최근 3번: {list.length > 0 ? list.map(formatLatency).join(' · ') : '-'}
                </p>
              </div>
            );
          })}
        </div>
        <h3 className="check-subheading">이벤트 기록</h3>
        {/* Scrolls when long: focusable so keyboard users can scroll it (axe scrollable-region-focusable). */}
        <ol className="check-log" data-testid="check-log" aria-live="polite" aria-label="이벤트 기록" tabIndex={0}>
          {log.length === 0 ? <li className="check-log-empty">버튼을 누르면 여기에 기록돼요</li> : null}
          {log.map((line, i) => (
            <li key={String(log.length - i)}>{line}</li>
          ))}
        </ol>
      </motion.section>

      <motion.div className="check-back" {...rise(3)}>
        <Button
          variant="text"
          onClick={() => {
            navigate({ name: 'start' });
          }}
        >
          처음으로
        </Button>
      </motion.div>
    </main>
  );
}
