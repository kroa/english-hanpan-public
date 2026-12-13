import type { CompanionExpression } from "./companionExpressions";
import "./Companion.css";

/** 단짝 강아지 (T174 에셋). Original drawing; no romance cues. Screens do not use it yet. */

const INK = "#2d3a4a";
const BODY = "#fffaf2";
const SHADE = "#efe3d2";
const EAR = "#7d8aa6"; // slate, one ear only
const SPOT = "#f2cdb9";
const COLLAR = "#f2b8a2"; // peach/coral
const CHEEK = "#f6d3d8";
const STAR = "#f3d98b";

const LABELS: Readonly<Record<CompanionExpression, string>> = {
  default: "단짝 강아지",
  happy: "기뻐하는 단짝 강아지",
  cheer: "응원하는 단짝 강아지",
  sleepy: "졸린 단짝 강아지",
  curious: "궁금해하는 단짝 강아지",
};

function Eyes({ expression }: { expression: CompanionExpression }) {
  if (expression === "happy") {
    return (
      <g
        className="companion-eyes-happy"
        fill="none"
        stroke={INK}
        strokeWidth="2.5"
        strokeLinecap="round"
      >
        <path d="M40 54 Q46 47 52 54" />
        <path d="M68 54 Q74 47 80 54" />
      </g>
    );
  }
  if (expression === "sleepy") {
    return (
      <g
        className="companion-eyes-sleepy"
        fill="none"
        stroke={INK}
        strokeWidth="2.5"
        strokeLinecap="round"
      >
        <path d="M40 53 Q46 59 52 53" />
        <path d="M68 53 Q74 59 80 53" />
      </g>
    );
  }
  if (expression === "curious") {
    return (
      <g className="companion-eyes" fill={INK}>
        <ellipse cx="46" cy="53" rx="4.4" ry="5.4" />
        <ellipse cx="74" cy="53" rx="4.4" ry="5.4" />
        <circle cx="47.6" cy="51" r="1.6" fill="#fff" />
        <circle cx="75.6" cy="51" r="1.6" fill="#fff" />
        <path
          d="M68 43 Q74 39 80 42"
          fill="none"
          stroke={INK}
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      </g>
    );
  }
  return (
    <g className="companion-eyes" fill={INK}>
      <ellipse cx="46" cy="53" rx="3.6" ry="4.4" />
      <ellipse cx="74" cy="53" rx="3.6" ry="4.4" />
      <circle cx="47.2" cy="51.6" r="1.2" fill="#fff" />
      <circle cx="75.2" cy="51.6" r="1.2" fill="#fff" />
    </g>
  );
}

function Mouth({ expression }: { expression: CompanionExpression }) {
  if (expression === "happy") {
    return (
      <g>
        <path
          d="M52 66 Q60 78 68 66 Z"
          fill="#e58f86"
          stroke={INK}
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
      </g>
    );
  }
  if (expression === "sleepy") {
    return (
      <ellipse
        cx="60"
        cy="68"
        rx="3.4"
        ry="2.6"
        fill="#e58f86"
        stroke={INK}
        strokeWidth="2.2"
      />
    );
  }
  if (expression === "curious") {
    return (
      <path
        d="M56 68 Q60 72 64 68"
        fill="none"
        stroke={INK}
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    );
  }
  return (
    <path
      d="M54 67 Q57 71 60 67 Q63 71 66 67"
      fill="none"
      stroke={INK}
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  );
}

/** Inline SVG puppy, viewBox 120. Classes carry the idle animation hooks (see Companion.css). */
export function Companion({
  expression = "default",
  size = 120,
  idle = true,
}: {
  expression?: CompanionExpression;
  size?: number | string;
  idle?: boolean;
}) {
  return (
    <span
      className={`companion companion--${expression}${idle ? " companion--idle" : ""}`}
      data-expression={expression}
      style={{ width: size, height: size }}
    >
      <svg
        viewBox="0 0 120 120"
        role="img"
        aria-label={LABELS[expression]}
        xmlns="http://www.w3.org/2000/svg"
      >
        <ellipse cx="60" cy="112" rx="30" ry="4.5" fill={SHADE} />
        {/* thin curled tail */}
        <g className="companion-tail">
          <path
            d="M84 96 Q104 94 100 78 Q98 70 106 70"
            fill="none"
            stroke={INK}
            strokeWidth="2.5"
            strokeLinecap="round"
          />
        </g>
        <g className="companion-body">
          {/* cheering arm holding a star */}
          <path
            d="M40 96 Q36 108 46 110 L74 110 Q84 108 80 96 Q78 82 60 82 Q42 82 40 96 Z"
            fill={BODY}
            stroke={INK}
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          <path
            d="M42 108 L50 108 M70 108 L78 108"
            stroke={INK}
            strokeWidth="2.5"
            strokeLinecap="round"
          />
          {expression === "cheer" && (
            <g transform="matrix(-1 0 0 1 120 0)">
              <g className="companion-star">
                <path
                  d="M82 94 Q106 92 107 62"
                  fill="none"
                  stroke={INK}
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
                <path
                  transform="translate(14 -18)"
                  d="M94 56 L97.4 64 L106 64.8 L99.4 70.4 L101.5 79 L94 74.4 L86.5 79 L88.6 70.4 L82 64.8 L90.6 64 Z"
                  fill={STAR}
                  stroke={INK}
                  strokeWidth="2.5"
                  strokeLinejoin="round"
                />
              </g>
            </g>
          )}
          {/* collar (no head ribbon) */}
          <path
            d="M46 84 Q60 92 74 84"
            fill="none"
            stroke={COLLAR}
            strokeWidth="6"
            strokeLinecap="round"
          />
          <circle
            cx="60"
            cy="91"
            r="3"
            fill={STAR}
            stroke={INK}
            strokeWidth="2"
          />
          {/* head */}
          <g
            className="companion-head"
            transform={
              expression === "curious" ? "rotate(-6 60 84)" : undefined
            }
          >
            <ellipse
              cx="60"
              cy="58"
              rx="32"
              ry="28"
              fill={BODY}
              stroke={INK}
              strokeWidth="2.5"
            />
            <ellipse cx="48" cy="36" rx="7" ry="5" fill={SPOT} />
            <g className="companion-ear-l">
              <path
                d="M32 40 Q18 44 20 62 Q22 72 32 68 Q38 58 36 44 Z"
                fill={EAR}
                stroke={INK}
                strokeWidth="2.5"
                strokeLinejoin="round"
              />
            </g>
            <g className="companion-ear-r">
              <path
                d="M88 40 Q102 44 100 62 Q98 72 88 68 Q82 58 84 44 Z"
                fill={BODY}
                stroke={INK}
                strokeWidth="2.5"
                strokeLinejoin="round"
              />
            </g>
            <ellipse cx="38" cy="64" rx="5" ry="3.2" fill={CHEEK} />
            <ellipse cx="82" cy="64" rx="5" ry="3.2" fill={CHEEK} />
            <Eyes expression={expression} />
            <ellipse cx="60" cy="60" rx="4.6" ry="3.2" fill={INK} />
            <Mouth expression={expression} />
          </g>
        </g>
      </svg>
    </span>
  );
}
