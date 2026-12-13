export type CompanionItemKind = "hat" | "scarf" | "cushion";

export const COMPANION_ITEMS: readonly CompanionItemKind[] = [
  "hat",
  "scarf",
  "cushion",
];

export const COMPANION_ITEM_LABELS: Readonly<
  Record<CompanionItemKind, string>
> = {
  hat: "단짝 모자",
  scarf: "단짝 목도리",
  cushion: "단짝 방석",
};
