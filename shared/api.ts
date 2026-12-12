// Types and error codes shared by web/ and worker/ (ADR 0004, ADR 0007 5-3).
// Rule: no runtime dependencies. Do not import React, DOM, Node or Workers APIs here.

/**
 * The only place API error codes and their HTTP statuses are defined
 * (docs/architecture.md 5장). Add a code here before using it anywhere.
 */
export const API_ERROR_STATUS = {
  invalid_input: 400,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  method_not_allowed: 405,
  conflict: 409,
  payload_too_large: 413,
  unsupported_media_type: 415,
  invalid_code: 422,
  rate_limited: 429,
  internal_error: 500,
} as const satisfies Record<string, number>;

export type ApiErrorCode = keyof typeof API_ERROR_STATUS;

/** Body of every error response: a single fixed code, never request data or internals. */
export interface ApiErrorBody {
  readonly error: ApiErrorCode;
}

/** `GET /api/health`. The `{ ok: true }` shape is the health-check-only exception (ADR 0004). */
export interface HealthResponse {
  readonly ok: true;
}

export function isApiErrorCode(value: unknown): value is ApiErrorCode {
  return typeof value === 'string' && Object.hasOwn(API_ERROR_STATUS, value);
}
