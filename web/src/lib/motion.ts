/** Keyframes and timings shared by components (transform/opacity only). Mirrors docs/design/components.md. */

export const STAGGER_S = 0.08;

/** Spring used for entrances: lands with a small overshoot. */
export const SPRING_ENTER = { type: 'spring', stiffness: 420, damping: 22, mass: 0.8 } as const;

/** Wrong answer: soft left/right sway, never more than 8px. */
export const SHAKE_KEYFRAMES: Keyframe[] = [0, -8, 8, -6, 6, 0].map((x) => ({
  transform: `translateX(${x}px)`,
}));
export const SHAKE_TIMING: KeyframeAnimationOptions = {
  duration: 400,
  easing: 'cubic-bezier(0.65, 0, 0.35, 1)',
};

/** Correct answer: quick pop. */
export const POP_KEYFRAMES: Keyframe[] = [1, 1.06, 1].map((s) => ({ transform: `scale(${s})` }));
export const POP_TIMING: KeyframeAnimationOptions = {
  duration: 360,
  easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
};

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;
}

/** Screen change (ADR 0009 1절): slide + scale in, quick fade/scale out. transform/opacity only. */
export const SCREEN_TRANSITION = {
  initial: { opacity: 0, x: 24, scale: 0.98 },
  animate: { opacity: 1, x: 0, scale: 1 },
  exit: { opacity: 0, x: -24, scale: 0.98 },
} as const;
export const SCREEN_ENTER = { type: 'spring', stiffness: 380, damping: 30, mass: 0.8 } as const;
export const SCREEN_EXIT = { duration: 0.16, ease: [0.65, 0, 0.35, 1] } as const;

/** Setup screen pieces rise 12px and fade in, one after another (setup-and-grade-theme.md). */
export const RISE_IN = { initial: { opacity: 0, y: 12 }, animate: { opacity: 1, y: 0 } } as const;
export const RISE_IN_TIMING = { duration: 0.28, ease: [0.22, 1, 0.36, 1] } as const;

/** Error: input card sways ±6px twice (320ms). */
export const SETUP_SHAKE_X = [0, -6, 6, -6, 6, 0];
export const SETUP_SHAKE_TIMING = { duration: 0.32, ease: [0.65, 0, 0.35, 1] } as const;

/** Grade pick: 0.96 → 1.04 → 1 (280ms spring feel). Start button wakes up: 1 → 1.06 → 1. */
export const PICK_SCALE = [0.96, 1.04, 1];
export const WAKE_SCALE = [1, 1.06, 1];
export const BOUNCE_TIMING = { duration: 0.28, ease: [0.34, 1.56, 0.64, 1] } as const;

/** Welcome after setup: mascot jumps -16px; stays this long before going home (tap skips). */
export const WELCOME_JUMP_Y = [0, -16, 0];
export const WELCOME_JUMP_TIMING = { duration: 0.6, ease: [0.34, 1.56, 0.64, 1] } as const;
export const WELCOME_HOLD_MS = 700;
