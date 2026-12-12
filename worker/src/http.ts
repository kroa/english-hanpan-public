// JSON response helpers. Every API response goes through here so the headers stay uniform.

import { API_ERROR_STATUS, type ApiErrorCode } from '../../shared/api';
import type { ApiResult } from './routes';

const JSON_HEADERS: Readonly<Record<string, string>> = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
};

export function json(body: unknown, status: number, extraHeaders: Readonly<Record<string, string>> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...JSON_HEADERS, ...extraHeaders },
  });
}

/** `{ "error": "<code>" }` with the status from the single mapping table in shared/api.ts. */
export function errorResponse(code: ApiErrorCode, extraHeaders: Readonly<Record<string, string>> = {}): Response {
  return json({ error: code }, API_ERROR_STATUS[code], extraHeaders);
}

export function toResponse(result: ApiResult): Response {
  if (result.kind === 'ok') return json(result.body, result.status);
  return errorResponse(result.error, result.allow === undefined ? {} : { Allow: result.allow });
}
