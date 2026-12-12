// Pure API routing: no Workers runtime types, so it is unit-testable in Node (Vitest).

import type { ApiErrorCode, HealthResponse } from '../../shared/api';

/** HTTP methods the router distinguishes. Everything else maps to `OTHER`. */
export type Method = 'GET' | 'HEAD' | 'OTHER';

/** Exact, case-sensitive match (HTTP methods are case-sensitive). */
export function parseMethod(raw: string): Method {
  return raw === 'GET' || raw === 'HEAD' ? raw : 'OTHER';
}

export type ApiResult =
  | { readonly kind: 'ok'; readonly status: 200; readonly body: HealthResponse }
  | { readonly kind: 'error'; readonly error: ApiErrorCode; readonly allow?: string };

/** Whether a request path belongs to the API (and must be handled by the Worker). */
export function isApiPath(path: string): boolean {
  return path === '/api' || path.startsWith('/api/');
}

function stripTrailingSlash(path: string): string {
  return path.length > 1 && path.endsWith('/') ? path.slice(0, -1) : path;
}

/** Route an API request. Error results carry fixed codes only and never echo the request. */
export function route(method: Method, path: string): ApiResult {
  switch (stripTrailingSlash(path)) {
    case '/api/health':
      return method === 'OTHER'
        ? { kind: 'error', error: 'method_not_allowed', allow: 'GET, HEAD' }
        : { kind: 'ok', status: 200, body: { ok: true } };
    default:
      return { kind: 'error', error: 'not_found' };
  }
}
