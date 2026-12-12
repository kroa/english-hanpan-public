/** Test-only scene builders for lib/talk and the talk screen tests (never bundled: imported by tests only). */
import type { AnswerChoice, OpenTurn, SingleTurn, TalkLine, TalkSceneBody } from '../../data/talkSchema';

export const line = (en: string, extra: Partial<TalkLine> = {}): TalkLine => ({ en, ko: '뜻', ...extra });

export function single(id: string, next: string, wrongCount = 2, words: readonly string[] = []): SingleTurn {
  return {
    id,
    kind: 'single',
    mongle: line(`Question ${id}`, words.length > 0 ? { wordIds: words } : {}),
    answer: { id: `${id}-a`, line: line(`Answer ${id}`), reply: line(`Reply ${id}`), next },
    wrong: Array.from({ length: wrongCount }, (_, i) => ({ id: `${id}-w${i + 1}`, line: line(`Wrong ${id} ${i + 1}`) })),
  };
}

export function open(id: string, nexts: readonly string[]): OpenTurn {
  const choices: AnswerChoice[] = nexts.map((next, i) => ({
    id: `${id}-c${i + 1}`,
    line: line(`Pick ${id} ${i + 1}`),
    reply: line(`Nice ${id} ${i + 1}`),
    next,
  }));
  return { id, kind: 'open', mongle: line(`Choose ${id}`), choices };
}

/** Three single turns in a row, practice on every turn (like sample 01). */
export function threeTurnScene(): TalkSceneBody {
  return {
    sceneId: 'g3-test',
    start: 't1',
    turns: [single('t1', 't2'), single('t2', 't3'), single('t3', 'end')],
    practice: [
      { id: 'p1', turnId: 't1' },
      { id: 'p2', turnId: 't2' },
      { id: 'p3', turnId: 't3' },
    ],
  };
}
