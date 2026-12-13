/** 단짝 침대 (바구니 방석). 직접 그린 오리지널, 외부 자원 없음. 스칸디 파스텔, 초록·하트 없음. */
const INK = "#2d3a4a";
const PEACH = "#f2b8a2";
const PEACH_LIGHT = "#fbe3d9";
const SAND = "#efe3d2";
const CREAM = "#fffaf2";
const MUSTARD = "#f3d98b";

export function CompanionBed({ className }: { className?: string }) {
  const line = {
    stroke: INK,
    strokeWidth: 2,
    strokeLinejoin: "round" as const,
    strokeLinecap: "round" as const,
  };
  return (
    <svg
      className={className}
      data-companion-art="bed"
      viewBox="0 0 120 40"
      aria-hidden="true"
      focusable="false"
      xmlns="http://www.w3.org/2000/svg"
    >
      <ellipse cx="60" cy="37" rx="50" ry="2.5" fill={SAND} />
      <path
        d="M6 22 Q6 36 60 36 Q114 36 114 22 Q114 10 60 10 Q6 10 6 22 Z"
        fill={PEACH}
        {...line}
      />
      <path
        d="M14 22 Q14 15 60 15 Q106 15 106 22 Q106 28 60 28 Q14 28 14 22 Z"
        fill={PEACH_LIGHT}
        stroke="none"
      />
      <path
        d="M24 31 Q60 37 96 31"
        fill="none"
        stroke={CREAM}
        strokeWidth="2"
        strokeDasharray="1 5"
        strokeLinecap="round"
      />
      <circle cx="12" cy="20" r="3" fill={MUSTARD} {...line} />
      <circle cx="108" cy="20" r="3" fill={MUSTARD} {...line} />
    </svg>
  );
}
