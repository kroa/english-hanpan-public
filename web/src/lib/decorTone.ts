/**
 * Words of the closet and its home entry per grade band (docs/specs/decorate.md 2절, docs/design/decorate.md).
 * 1~2: pictures first, almost no words. 5~6: plain wording, no cheering sounds. Pure.
 */
import type { WearSlot } from '../data/decorSchema';
import type { GradeBand } from './grade';

export interface DecorTone {
  readonly title: string;
  readonly slotLabel: Readonly<Record<WearSlot, string>>;
  readonly clearAll: string;
  /** Where the next star gift is: null for 1~2 (shown with star shapes only). */
  readonly nextGiftLabel: string;
  /** All star gifts collected. */
  readonly allCollected: string;
  /** Shown above the grid before the first tap, null for 1~2. */
  readonly tapHint: string | null;
}

const SLOT_LABEL: Readonly<Record<WearSlot, string>> = { head: '머리', face: '얼굴', neck: '목', hand: '손' };

export const DECOR_TONE: Readonly<Record<GradeBand, DecorTone>> = {
  '1-2': { title: '몽글 옷장', slotLabel: SLOT_LABEL, clearAll: '모두 벗기', nextGiftLabel: '다음 선물', allCollected: '모두 모았어요!', tapHint: null },
  '3-4': {
    title: '몽글 옷장',
    slotLabel: SLOT_LABEL,
    clearAll: '모두 벗기',
    nextGiftLabel: '다음 선물',
    allCollected: '대단해요! 모두 모았어요!',
    tapHint: '입히고 싶은 걸 눌러 봐요',
  },
  '5-6': {
    title: '몽글 스타일',
    slotLabel: SLOT_LABEL,
    clearAll: '모두 벗기',
    nextGiftLabel: '다음 선물',
    allCollected: '모든 별 선물을 받았어요',
    tapHint: '아이템을 눌러 입혀 보세요',
  },
};

/** "별 3개 더" (3~6학년); 1~2 shows star shapes instead. */
export const starsLeftText = (n: number): string => `별 ${String(n)}개 더`;

/** Home entry subtitle: collected count for 3학년 이상, none for 1~2. */
export function closetEntrySub(band: GradeBand, owned: number, total: number): string | null {
  return band === '1-2' ? null : `${String(owned)} / ${String(total)}`;
}

export interface RoomTone {
  readonly title: string;
  /** Hint under the room; null for 1~2 (pictures only). */
  readonly hint: string | null;
  readonly bgButton: string;
  readonly closetButton: string;
  readonly remove: string;
  readonly close: string;
  readonly kindLabel: Readonly<Record<'bg' | 'furniture' | 'wall' | 'floor', string>>;
}

const KIND_LABEL = { bg: '배경', furniture: '가구', wall: '벽', floor: '바닥' } as const;

export const ROOM_TONE: Readonly<Record<GradeBand, RoomTone>> = {
  '1-2': { title: '내 방', hint: null, bgButton: '배경 바꾸기', closetButton: '몽글 옷장', remove: '치우기', close: '닫기', kindLabel: KIND_LABEL },
  '3-4': {
    title: '내 방',
    hint: '빈칸을 누르면 놓을 수 있어요',
    bgButton: '배경 바꾸기',
    closetButton: '몽글 옷장',
    remove: '치우기',
    close: '닫기',
    kindLabel: KIND_LABEL,
  },
  '5-6': {
    title: '내 공간',
    hint: '빈칸을 눌러 소품을 놓아 보세요',
    bgButton: '배경 바꾸기',
    closetButton: '몽글 스타일',
    remove: '치우기',
    close: '닫기',
    kindLabel: KIND_LABEL,
  },
};

export interface ItemCardTone {
  /** Heading for `count` new items. */
  readonly title: (count: number) => string;
  readonly wear: string;
  readonly place: string;
  readonly later: string;
}

/** New-item card on the result screen (docs/design/decorate.md): no cheering sounds for 5~6, no prices or odds anywhere. */
export const ITEM_CARD_TONE: Readonly<Record<GradeBand, ItemCardTone>> = {
  '1-2': { title: () => '새 선물!', wear: '입어 보기', place: '방에 놓기', later: '나중에' },
  '3-4': { title: (n) => `새 아이템 ${String(n)}개를 받았어요!`, wear: '입어 보기', place: '방에 놓기', later: '나중에' },
  '5-6': { title: (n) => `새 아이템 ${String(n)}개`, wear: '입어 보기', place: '방에 놓기', later: '나중에' },
};

/** Screen-reader name of a room spot. */
export const spotLabel = (kind: string, name: string | null, index: number): string =>
  name === null ? `${kind} ${String(index + 1)}번 칸, 비어 있어요. 놓기` : `${kind} ${String(index + 1)}번 칸, ${name}. 바꾸기`;

/** Screen-reader sentence for what Mongle wears. */
export function wearSummary(names: readonly string[]): string {
  return names.length === 0 ? '몽글, 아무것도 입지 않았어요' : `몽글, ${names.join(', ')} 착용`;
}

/** Home winter gift line (docs/specs/decorate-v2.md 2-3절): "공부한 날 N일 더" for 3+, praise when all 8 are collected. */
export const SEASON_GIFT_DONE: Readonly<Record<GradeBand, string>> = {
  '1-2': '겨울 선물을 다 모았어요',
  '3-4': '겨울 선물을 다 모았어요',
  '5-6': '겨울 선물을 모두 모았어요',
};

export const seasonDaysLeftText = (daysLeft: number): string => `겨울 선물까지 공부한 날 ${String(daysLeft)}일 더`;

export const seasonGiftAriaLabel = (daysLeft: number): string => `겨울 선물까지 공부한 날 ${String(daysLeft)}일 더`;
