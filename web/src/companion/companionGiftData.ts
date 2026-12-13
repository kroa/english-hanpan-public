export type CompanionGiftKind = "sitCushion" | "familyFrame";

/** 선물 아이템과 해금 레벨 (docs/specs/expansion-teen-adult.md 7-3). */
export const COMPANION_GIFTS: readonly {
  readonly kind: CompanionGiftKind;
  readonly level: number;
}[] = [
  { kind: "sitCushion", level: 8 },
  { kind: "familyFrame", level: 20 },
];

export const COMPANION_GIFT_LABELS: Readonly<Record<CompanionGiftKind, string>> =
  {
    sitCushion: "함께 앉는 쿠션",
    familyFrame: "가족사진 액자",
  };
