import "./Companion.css";

/** 단짝 꾸미기 아이템 3칸 (T173). Original drawings, Scandi pastel, no green, no romance cues. */

import {
  COMPANION_ITEM_LABELS,
  type CompanionItemKind,
} from "./companionItemData";

const INK = "#2d3a4a";
const MUSTARD = "#f3d98b";
const PEACH = "#f2b8a2";
const SLATE = "#7d8aa6";
const CREAM = "#fffaf2";
const SAND = "#efe3d2";

function Art({ kind }: { kind: CompanionItemKind }) {
  const line = {
    stroke: INK,
    strokeWidth: 2.5,
    strokeLinejoin: "round" as const,
    strokeLinecap: "round" as const,
  };
  if (kind === "hat") {
    return (
      <g>
        <path d="M30 78 Q30 30 60 30 Q90 30 90 78 Z" fill={MUSTARD} {...line} />
        <path
          d="M24 78 Q60 90 96 78 Q96 70 60 72 Q24 70 24 78 Z"
          fill={PEACH}
          {...line}
        />
        <circle cx="60" cy="26" r="6" fill={CREAM} {...line} />
        <path d="M44 52 Q60 46 76 52" fill="none" {...line} />
      </g>
    );
  }
  if (kind === "scarf") {
    return (
      <g>
        <path
          d="M22 48 Q60 70 98 48 L98 64 Q60 86 22 64 Z"
          fill={SLATE}
          {...line}
        />
        <path d="M78 70 L90 100 L72 102 L66 76 Z" fill={SLATE} {...line} />
        <path
          d="M70 90 L84 88 M72 98 L86 96"
          fill="none"
          stroke={CREAM}
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <path
          d="M36 56 L36 70 M52 62 L52 76"
          fill="none"
          stroke={CREAM}
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      </g>
    );
  }
  return (
    <g>
      <ellipse cx="60" cy="96" rx="42" ry="8" fill={SAND} />
      <path
        d="M18 74 Q18 56 60 56 Q102 56 102 74 Q102 92 60 92 Q18 92 18 74 Z"
        fill={PEACH}
        {...line}
      />
      <path
        d="M30 70 Q60 62 90 70"
        fill="none"
        stroke={CREAM}
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      <circle cx="60" cy="74" r="4" fill={MUSTARD} {...line} />
    </g>
  );
}

export function CompanionItem({
  kind,
  size = 96,
}: {
  kind: CompanionItemKind;
  size?: number | string;
}) {
  return (
    <span
      className="companion-item"
      data-item={kind}
      style={{ width: size, height: size, display: "inline-block" }}
    >
      <svg
        viewBox="0 0 120 120"
        role="img"
        aria-label={COMPANION_ITEM_LABELS[kind]}
        xmlns="http://www.w3.org/2000/svg"
        style={{ display: "block", width: "100%", height: "100%" }}
      >
        <Art kind={kind} />
      </svg>
    </span>
  );
}
