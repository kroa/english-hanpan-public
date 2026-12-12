/**
 * Parent notice for the treasure box (docs/specs/decorate-v2.md 1-4, ADR 0016 1절).
 * Keeps the wording in one constant so unit tests verify prohibited-word rules and parity-order consistency.
 * Screen exposure is deferred to a follow-up (decorate-v2.md 1-6).
 */
export const BOX_PARENT_NOTE =
  '스티커와 꾸미기 아이템이 정해진 순서로 번갈아 나오고, 한쪽을 다 받으면 남은 것만 나와요. 확률은 없고, 지금은 구매할 수 없어요. 받은 아이템은 이 기기에만 저장되고, 앱 데이터를 지우면 함께 지워져요.';
