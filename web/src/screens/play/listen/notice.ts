/** Reading-mode notice: 3s plain; 7s when it carries a how-to-fix hint a parent has to read (디자인 권고). */
export const NOTICE_MS = 3000;
export const NOTICE_WITH_HINT_MS = 7000;
export function noticeMs(hint: string | undefined): number {
  return hint ? NOTICE_WITH_HINT_MS : NOTICE_MS;
}
