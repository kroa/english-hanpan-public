/**
 * Every child-facing phrase of the result rewards in one place (docs/content/treasure-v1.md, 검수).
 * Pure data and small functions, per grade band. No probability, price, "유료", lock or "못 받았어요" wording anywhere.
 */
import type { GradeBand } from './grade';
import type { BoxKind } from './settleRound';

export interface PerfectCopy {
  readonly title: string;
  /** Small line under the title; null for 1~2학년. */
  readonly sub: string | null;
  /** "화면을 탭하면 넘어가요"; null for 1~2학년. */
  readonly tapHint: string | null;
}

export function perfectCopy(band: GradeBand, total: number): PerfectCopy {
  const title = '다 맞았어요!';
  if (band === '1-2') return { title, sub: null, tapHint: null };
  const tapHint = '화면을 탭하면 넘어가요';
  return band === '3-4'
    ? { title, sub: `${String(total)}문제를 모두 한 번에!`, tapHint }
    : { title, sub: `${String(total)}문제 전부 첫 시도 정답`, tapHint };
}

export interface OwnedAgainCopy {
  readonly title: string;
  /** Small line; null when the sticker's own name is shown instead (5~6) or nothing (1~2). */
  readonly sub: string | null;
  /** 5~6학년 shows the sticker name as the small line. */
  readonly showName: boolean;
}

/** Read after the visible words, so the accessible name always contains what is shown (axe label-content-name-mismatch). */
export const OWNED_AGAIN_SR_SUFFIX = ', 도감에서 보기';

export const OWNED_AGAIN_COPY: Readonly<Record<GradeBand, OwnedAgainCopy>> = {
  '1-2': { title: '내 스티커!', sub: null, showName: false },
  '3-4': { title: '이미 모은 스티커예요', sub: '또 만났네요!', showName: false },
  '5-6': { title: '이미 보유한 스티커예요', sub: null, showName: true },
};

export interface BoxArrivalCopy {
  readonly title: string | null;
  readonly sub: string | null;
}

/** Arrival card text by how many boxes came (1 or 2). 1~2학년: no text, only Mongle and the box. */
export function boxArrivalCopy(band: GradeBand, count: number): BoxArrivalCopy {
  if (band === '1-2') return { title: null, sub: null };
  if (count >= 2) return { title: `선물이 ${String(count)}개!`, sub: '하나씩 열어 봐요' };
  return band === '3-4' ? { title: '선물 도착!', sub: '몽글이 가져왔어요' } : { title: '보물상자 도착', sub: null };
}

/** The two box names (a label under the stacked boxes). null = no label (1~2학년 shows dots only). */
export function boxLabel(band: GradeBand, kind: BoxKind): string | null {
  if (band === '1-2') return null;
  if (band === '3-4') return kind === 'active' ? '잘했어 상자' : '끝까지 상자';
  return kind === 'active' ? '활약 상자' : '완주 상자';
}

export const BOX_BUTTONS = { open: '열기', later: '나중에', ok: '좋아요', book: '도감에서 보기' } as const;
export const TREASURE_TAG = '보물 스티커';

export interface BoxOpenedCopy {
  /** null = no text (1~2학년 praise). */
  readonly title: string | null;
  readonly sub: string | null;
}

/** Card after opening. `name` is the sticker name (5~6학년 title), `owned`/`total` the treasure count ("보물 스티커 5/12"). */
export function boxOpenedCopy(band: GradeBand, name: string, owned: number, total: number): BoxOpenedCopy {
  if (band === '1-2') return { title: '짠!', sub: null };
  if (band === '3-4') return { title: '새 스티커!', sub: '도감에 붙였어요' };
  return { title: name, sub: `${TREASURE_TAG} ${String(owned)}/${String(total)}` };
}

/** Nothing left in the box: Mongle praise only (1~2학년 no text). */
export function boxPraiseCopy(band: GradeBand): string | null {
  if (band === '1-2') return null;
  return band === '3-4' ? '오늘도 최고야!' : '오늘도 잘했어요';
}

/** Home chip and book labels. */
export const TREASURE_TAB = '보물 스티커';
export const BOX_CHIP = { before: '보물상자 ', after: '개, 열기' } as const;

/** The waiting box sways for 1~2·3~4학년; 5~6학년 keeps it still (result-reward.md 3절). The opening shake stays for everyone. */
export function boxWaitState(band: GradeBand): 'idle' | 'still' {
  return band === '5-6' ? 'still' : 'idle';
}
