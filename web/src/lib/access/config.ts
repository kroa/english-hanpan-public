/**
 * The one switch for the free-plan limits (정책 결정, T94).
 * false = test period: every pack is open and plays per day are unlimited.
 * To turn the limits back on, set DEFAULT_ACCESS_LIMITS_ENABLED to true (or build with VITE_ACCESS_LIMITS=on).
 */
export const DEFAULT_ACCESS_LIMITS_ENABLED = false;

const override: unknown = import.meta.env.VITE_ACCESS_LIMITS;

/** Build-time value: VITE_ACCESS_LIMITS=on|off overrides the default (used by the E2E to run both modes). */
export const ACCESS_LIMITS_ENABLED: boolean =
  override === 'on' ? true : override === 'off' ? false : DEFAULT_ACCESS_LIMITS_ENABLED;
