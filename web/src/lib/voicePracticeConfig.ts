/**
 * The one switch for 따라 말하기 녹음 → 내 목소리 듣기 (ADR 0011 정책 결정, T98).
 * true = the record button shows where the browser supports it (default). false = the screen is the old
 * "했어요" self-check only, for an immediate stop in operation: set DEFAULT_VOICE_PRACTICE_ENABLED to false
 * (or build with VITE_VOICE_PRACTICE=off).
 */
export const DEFAULT_VOICE_PRACTICE_ENABLED = true;

const override: unknown = import.meta.env.VITE_VOICE_PRACTICE;

/** Build-time value: VITE_VOICE_PRACTICE=on|off overrides the default. */
export const VOICE_PRACTICE_ENABLED: boolean =
  override === 'on' ? true : override === 'off' ? false : DEFAULT_VOICE_PRACTICE_ENABLED;

/**
 * 보안 정책 / 정책 결정 2: the full "저장·전송" wording may only ship together with the passing M3 E2E
 * (web/e2e/voice.spec.ts: no request and no stored audio during and after a round). That spec is in this
 * build's suite, so the full wording is on. Set to false to fall back to the L5 original "저장되지 않아요".
 */
export const NO_SEND_COPY_VERIFIED = true;
