// Ported 1:1 from the former Rust tests in worker/src/routes.rs (T72), plus a few edge cases.
import { describe, expect, it } from 'vitest';
import { toResponse } from './http';
import { isApiPath, parseMethod, route } from './routes';

async function bodyOf(path: string, method = 'GET'): Promise<string> {
  return toResponse(route(parseMethod(method), path)).text();
}

describe('route', () => {
  it('health returns ok json', async () => {
    const res = route('GET', '/api/health');
    expect(res).toEqual({ kind: 'ok', status: 200, body: { ok: true } });
    expect('allow' in res).toBe(false);
    expect(await bodyOf('/api/health')).toBe('{"ok":true}');
  });

  it('health accepts trailing slash and HEAD', () => {
    expect(toResponse(route('GET', '/api/health/')).status).toBe(200);
    expect(toResponse(route('HEAD', '/api/health')).status).toBe(200);
    expect(toResponse(route('HEAD', '/api/health/')).status).toBe(200);
  });

  it('health rejects other methods with 405 and Allow', async () => {
    for (const method of ['POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS']) {
      const res = toResponse(route(parseMethod(method), '/api/health'));
      expect(res.status, method).toBe(405);
      expect(await res.text(), method).toBe('{"error":"method_not_allowed"}');
      expect(res.headers.get('Allow'), method).toBe('GET, HEAD');
    }
  });

  it('unknown api paths are generic 404', async () => {
    for (const path of [
      '/api',
      '/api/',
      '/api/nope',
      '/api/health/extra',
      '/api/health//',
      '/api/../etc/passwd',
      '/api/%3Cscript%3E',
    ]) {
      const res = toResponse(route('GET', path));
      expect(res.status, path).toBe(404);
      expect(await res.text(), path).toBe('{"error":"not_found"}');
      expect(res.headers.get('Allow'), path).toBeNull();
    }
  });

  it('unknown paths are 404 regardless of method', () => {
    expect(toResponse(route(parseMethod('POST'), '/api/nope')).status).toBe(404);
  });

  it('error body never echoes input', async () => {
    expect(await bodyOf('/api/secret-internal-name')).not.toContain('secret');
    expect(await bodyOf('/api/health', 'SECRET-METHOD')).not.toContain('SECRET');
  });
});

describe('parseMethod', () => {
  it('is exact', () => {
    expect(parseMethod('GET')).toBe('GET');
    expect(parseMethod('HEAD')).toBe('HEAD');
    expect(parseMethod('get')).toBe('OTHER');
    expect(parseMethod('head')).toBe('OTHER');
    expect(parseMethod('DELETE')).toBe('OTHER');
    expect(parseMethod('')).toBe('OTHER');
    expect(parseMethod(' GET')).toBe('OTHER');
  });
});

describe('isApiPath', () => {
  it('detects api paths', () => {
    expect(isApiPath('/api')).toBe(true);
    expect(isApiPath('/api/')).toBe(true);
    expect(isApiPath('/api/health')).toBe(true);
    expect(isApiPath('/apis')).toBe(false);
    expect(isApiPath('/')).toBe(false);
    expect(isApiPath('/assets/app.js')).toBe(false);
    expect(isApiPath('/API/health')).toBe(false);
  });
});
