/** Pure helpers for the hidden /check-sound diagnosis screen. No child data is read or shown. */
import { englishVoices, parseVoiceLang, pickEnglishVoice, type VoiceLike } from './speech';

export interface VoiceSummary {
  readonly total: number;
  /** English voices (any region), in the order the game tries them. */
  readonly english: readonly VoiceLike[];
  /** The voice the game would use, or null. */
  readonly picked: VoiceLike | null;
  /** Every language in the list with its count, most common first ("ko-kr ×3"). */
  readonly languages: readonly { readonly lang: string; readonly count: number }[];
}

export function summarizeVoices(voices: readonly VoiceLike[]): VoiceSummary {
  const counts = new Map<string, number>();
  for (const v of voices) {
    const { language, region } = parseVoiceLang(v.lang);
    const key = region ? `${language}-${region}` : language || '(없음)';
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const english = englishVoices(voices);
  return {
    total: voices.length,
    english,
    picked: pickEnglishVoice(voices),
    languages: [...counts.entries()]
      .map(([lang, count]) => ({ lang, count }))
      .sort((a, b) => b.count - a.count || a.lang.localeCompare(b.lang)),
  };
}

/** One-line verdict for a parent or the team, from what the screen has seen so far. */
export type SoundVerdict = 'unsupported' | 'no_voices' | 'no_english' | 'has_english';
export function voiceVerdict(supported: boolean, summary: VoiceSummary): SoundVerdict {
  if (!supported) return 'unsupported';
  if (summary.total === 0) return 'no_voices';
  return summary.english.length === 0 ? 'no_english' : 'has_english';
}

export const VERDICT_TEXT: Readonly<Record<SoundVerdict, string>> = {
  unsupported: '이 브라우저는 발음 기능(speechSynthesis)이 없어요. Chrome이나 삼성 인터넷에서 열어 주세요.',
  no_voices: '음성 목록이 비어 있어요. 브라우저가 막고 있을 수 있어요(예: Brave). 아래 테스트로 확인해 주세요.',
  no_english: '영어 음성이 없어요. 휴대폰 설정 > 텍스트 음성 변환에서 영어를 설치해 주세요.',
  has_english: '영어 음성이 있어요. 아래 테스트에서 start와 end가 찍히는지 확인해 주세요.',
};

/** "12ms start" style log line, relative to the tap. */
export function logLine(sinceTapMs: number, event: string, detail?: string): string {
  const ms = Math.max(0, Math.round(sinceTapMs));
  return detail ? `${ms}ms ${event} (${detail})` : `${ms}ms ${event}`;
}

/** T117 measurement: tap-to-start latency of the game's own speaker, for a word, a talk line and its first clause. */
export const MONGLE_LINE = "I'm at the station. How do I get to the library?";

/** First piece of a sentence cut at a comma or period (the whole text when there is no cut). */
export function firstClause(text: string): string {
  const m = /^[^,.]*[,.]?/.exec(text.trim());
  return (m?.[0] ?? text).trim();
}

export type LatencyKey = 'word' | 'line' | 'clause';

export interface LatencyTest {
  readonly key: LatencyKey;
  readonly label: string;
  readonly text: string;
}

export const LATENCY_TESTS: readonly LatencyTest[] = [
  { key: 'word', label: '짧은 단어', text: 'dog' },
  { key: 'line', label: '회화 문장', text: MONGLE_LINE },
  { key: 'clause', label: '문장 첫 조각', text: firstClause(MONGLE_LINE) },
];

export const LATENCY_KEEP = 3;

/** Newest first, at most LATENCY_KEEP kept. Never mutates the input. */
export function pushLatency(list: readonly number[], ms: number): number[] {
  return [Math.max(0, Math.round(ms)), ...list].slice(0, LATENCY_KEEP);
}

export function formatLatency(ms: number | undefined): string {
  return ms === undefined ? '-' : `${String(ms)}ms`;
}
