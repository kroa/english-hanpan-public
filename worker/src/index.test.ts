// Entry point tests with a fake ASSETS binding (no Workers runtime needed).
import { describe, expect, it, vi } from 'vitest';
import { API_ERROR_STATUS, isApiErrorCode } from '../../shared/api';
import { errorResponse } from './http';
import worker from './index';

type FetchArgs = Parameters<NonNullable<typeof worker.fetch>>;

function makeEnv() {
  const assetsFetch = vi.fn(() => Promise.resolve(new Response('<!doctype html>', { status: 200 })));
  const env = { ASSETS: { fetch: assetsFetch } } as unknown as FetchArgs[1];
  return { env, assetsFetch };
}


async function call(path: string, method = 'GET') {
  const { env, assetsFetch } = makeEnv();
  const request = new Request(`https://hanpan.example${path}`, { method }) as unknown as FetchArgs[0];
  const res = await worker.fetch(request, env);
  return { res, assetsFetch };
}

describe('worker fetch', () => {
  it('GET /api/health returns 200 {"ok":true} with JSON security headers', async () => {
    const { res, assetsFetch } = await call('/api/health');
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('{"ok":true}');
    expect(res.headers.get('Content-Type')).toBe('application/json; charset=utf-8');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(assetsFetch).not.toHaveBeenCalled();
  });

  it('HEAD /api/health returns 200', async () => {
    const { res } = await call('/api/health', 'HEAD');
    expect(res.status).toBe(200);
  });

  it('POST /api/health returns 405 with Allow and security headers', async () => {
    const { res } = await call('/api/health', 'POST');
    expect(res.status).toBe(405);
    expect(await res.text()).toBe('{"error":"method_not_allowed"}');
    expect(res.headers.get('Allow')).toBe('GET, HEAD');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
  });

  it('unknown /api/* returns 404 not_found with security headers, query ignored', async () => {
    const { res, assetsFetch } = await call('/api/nope?x=<script>');
    expect(res.status).toBe(404);
    expect(await res.text()).toBe('{"error":"not_found"}');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(assetsFetch).not.toHaveBeenCalled();
  });

  it('non-API paths are forwarded to ASSETS unchanged', async () => {
    for (const path of ['/', '/apis', '/assets/app.js', '/profile/1']) {
      const { res, assetsFetch } = await call(path);
      expect(assetsFetch, path).toHaveBeenCalledTimes(1);
      const forwarded = assetsFetch.mock.calls[0] as unknown as [Request];
      expect(new URL(forwarded[0].url).pathname, path).toBe(path);
      expect(await res.text(), path).toBe('<!doctype html>');
    }
  });
});

describe('error table', () => {
  it('maps every code to its documented status (architecture.md 5장)', () => {
    expect(API_ERROR_STATUS).toEqual({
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
    });
  });

  it('errorResponse uses the table status and a single-field body', async () => {
    for (const [code, status] of Object.entries(API_ERROR_STATUS)) {
      if (!isApiErrorCode(code)) throw new Error(code);
      const res = errorResponse(code);
      expect(res.status, code).toBe(status);
      expect(await res.json(), code).toEqual({ error: code });
      expect(res.headers.get('Cache-Control'), code).toBe('no-store');
    }
  });

  it('isApiErrorCode accepts only table codes', () => {
    expect(isApiErrorCode('not_found')).toBe(true);
    expect(isApiErrorCode('toString')).toBe(false);
    expect(isApiErrorCode('NOT_FOUND')).toBe(false);
    expect(isApiErrorCode(404)).toBe(false);
  });
});
