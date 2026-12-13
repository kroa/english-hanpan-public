/** 단짝 선물 아이템: 레벨 8 함께 앉는 쿠션, 레벨 20 가족사진 액자. 직접 그린 오리지널. 인물·하트·연애 암시 없음. */
import {
  COMPANION_GIFT_LABELS,
  type CompanionGiftKind,
} from "./companionGiftData";

const INK = "#2d3a4a";
const MUSTARD = "#f3d98b";
const PEACH = "#f2b8a2";
const SLATE = "#7d8aa6";
const CREAM = "#fffaf2";
const SAND = "#efe3d2";
const SKY = "#d9e4f2";

function Art({ kind }: { kind: CompanionGiftKind }) {
  const line = {
    stroke: INK,
    strokeWidth: 2.5,
    strokeLinejoin: "round" as const,
    strokeLinecap: "round" as const,
  };
  if (kind === "sitCushion") {
    // two-seat floor cushion, side by side, no touching figures
    return (
      <g>
        <ellipse cx="60" cy="98" rx="50" ry="7" fill={SAND} />
        <path
          d="M10 70 Q10 50 60 50 Q110 50 110 70 Q110 92 60 92 Q10 92 10 70 Z"
          fill={SKY}
          {...line}
        />
        <path
          d="M60 52 L60 90"
          fill="none"
          stroke={INK}
          strokeWidth="2"
          strokeDasharray="1 6"
          strokeLinecap="round"
        />
        <path
          d="M22 68 Q38 61 50 66 M70 66 Q82 61 98 68"
          fill="none"
          stroke={CREAM}
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        <circle cx="15" cy="72" r="4" fill={MUSTARD} {...line} />
        <circle cx="105" cy="72" r="4" fill={MUSTARD} {...line} />
      </g>
    );
  }
  // family frame: dog and Mongle silhouettes standing apart, one star above
  return (
    <g>
      <rect x="14" y="16" width="92" height="88" rx="10" fill={PEACH} {...line} />
      <rect x="24" y="26" width="72" height="68" rx="5" fill={CREAM} {...line} />
      <path d="M24 82 Q60 72 96 82 L96 94 L24 94 Z" fill={SAND} stroke="none" />
      <g fill={SLATE} stroke={INK} strokeWidth="2" strokeLinejoin="round">
        {/* dog silhouette */}
        <ellipse cx="42" cy="76" rx="11" ry="9" />
        <circle cx="42" cy="62" r="9" />
        <path d="M33 58 Q28 62 31 70 Q36 66 36 58 Z" />
        <path d="M51 72 Q60 66 56 76" fill="none" />
        {/* Mongle silhouette */}
        <ellipse cx="76" cy="74" rx="11" ry="12" />
        <path d="M66 70 Q60 66 63 76 Z" />
        <path d="M86 70 Q92 66 89 76 Z" />
      </g>
      <path
        d="M60 36 L62.4 41.2 L68 41.8 L63.8 45.6 L65 51 L60 48.2 L55 51 L56.2 45.6 L52 41.8 L57.6 41.2 Z"
        fill={MUSTARD}
        {...line}
        strokeWidth="2"
      />
    </g>
  );
}

export function CompanionGift({
  kind,
  size = 96,
}: {
  kind: CompanionGiftKind;
  size?: number | string;
}) {
  return (
    <span
      className="companion-item"
      data-gift={kind}
      style={{ width: size, height: size, display: "inline-block" }}
    >
      <svg
        viewBox="0 0 120 120"
        role="img"
        aria-label={COMPANION_GIFT_LABELS[kind]}
        xmlns="http://www.w3.org/2000/svg"
        style={{ display: "block", width: "100%", height: "100%" }}
      >
        <Art kind={kind} />
      </svg>
    </span>
  );
}
