import type { CompanionExpression } from "./companionExpressions";

export interface RoomExpressionInput {
  readonly spot: "none" | "bed" | "beside";
  /** 방금 학습·방문 등으로 기쁜 상태 */
  readonly happy?: boolean;
  /** 아이템 편집 중이거나 아이가 방을 둘러보는 중 */
  readonly exploring?: boolean;
}

/** 방에서 쓸 표정 선택: 기쁨 > 침대에서 졸림 > 둘러볼 때 궁금함 > 기본. 순수 함수. */
export function pickRoomExpression(i: RoomExpressionInput): CompanionExpression {
  if (i.happy) return "happy";
  if (i.spot === "bed") return "sleepy";
  if (i.exploring) return "curious";
  return "default";
}
