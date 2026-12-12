import type { GradeBand } from '../../lib/grade';
import type { GridCell } from '../../lib/roomGrid';

const hasBatchim = (word: string): boolean => {
  const last = word.trim().at(-1);
  if (!last) return false;
  const code = last.charCodeAt(0);
  if (code < 0xac00 || code > 0xd7a3) return false;
  return (code - 0xac00) % 28 !== 0;
};

/** Screen-reader label for a room grid cell (ADR 0016 4-7절, 1-based row/col). */
export function cellAriaLabel(cell: GridCell, itemName: string | null, isCandidate: boolean): string {
  const zoneLabel = cell.zone === 'wall' ? '벽' : '바닥';
  const pos = `${zoneLabel} ${String(cell.row + 1)}줄 ${String(cell.col + 1)}번째 칸`;
  const content = itemName === null ? '비어 있음' : itemName;
  return `${pos}, ${content}${isCandidate ? ', 놓을 수 있어요' : ''}`;
}

export function pickPrompt(itemName: string): string {
  return `${itemName}${hasBatchim(itemName) ? '을' : '를'} 골랐어요. 놓을 칸을 고르세요`;
}

export const EDIT_COPY = {
  editStart: '방 꾸미기',
  editDone: '완료',
  undo: '되돌리기',
  reset: '처음 배치로',
  remove: '치우기',
  placed: '놓았어요',
  moved: '옮겼어요',
  removed: '치웠어요',
  undone: '되돌렸어요',
  resetDone: '원래 자리로 정리했어요',
  bgChanged: '배경을 바꿨어요',
  roomFull: '방이 꽉 찼어요. 하나를 치워 볼까요?',
  occupied: '여기는 이미 있어요. 빈 칸을 골라 보세요',
  wrongZone: '여기는 놓을 수 없어요. + 칸을 골라 보세요',
  pickFirst: '먼저 아래에서 아이템을 골라 보세요',
  resetTitle: '원래 자리로 정리할까요?',
  resetCancel: '취소',
  resetConfirm: '정리하기',
  coachAria: '아래에서 아이템을 고르고 반짝이는 + 칸을 눌러 놓아요',
} as const;

export const EDIT_HINT: Readonly<Record<GradeBand, string | null>> = {
  '1-2': null,
  '3-4': '아이템을 고른 뒤 + 칸을 눌러 놓아요',
  '5-6': '배치할 아이템이나 칸을 선택하세요',
};

export type SheetCategory = 'all' | 'floor' | 'wall' | 'bg';

export const SHEET_TABS: readonly { readonly id: SheetCategory; readonly label: string }[] = [
  { id: 'all', label: '전체' },
  { id: 'floor', label: '가구·바닥' },
  { id: 'wall', label: '벽' },
  { id: 'bg', label: '배경' },
];
