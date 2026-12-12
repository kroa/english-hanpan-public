import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** web/public/_headers → dist/_headers (Workers Static Assets). 보안 정책 (T98): exact values, never loosened. */
const raw = readFileSync(new URL('../../public/_headers', import.meta.url), 'utf8');
const lines = raw.split('\n').filter((l) => l.trim() !== '' && !l.trimStart().startsWith('#'));

function headersFor(path: string): Map<string, string> {
  const out = new Map<string, string>();
  let current: string | null = null;
  for (const line of lines) {
    if (!/^\s/.test(line)) {
      current = line.trim();
      continue;
    }
    if (current !== path) continue;
    const i = line.indexOf(':');
    out.set(line.slice(0, i).trim().toLowerCase(), line.slice(i + 1).trim());
  }
  return out;
}

describe('static response headers (보안 정책)', () => {
  const all = headersFor('/*');

  it('every path: microphone for this origin only, no camera, no location', () => {
    expect(all.get('permissions-policy')).toBe('microphone=(self), camera=(), geolocation=()');
  });

  it('CSP: same origin only, blob: only for media, no framing', () => {
    const csp = all.get('content-security-policy') ?? '';
    const directives = new Map(
      csp.split(';').map((d) => {
        const [name = '', ...values] = d.trim().split(/\s+/);
        return [name, values.join(' ')] as const;
      }),
    );
    expect(Object.fromEntries(directives)).toEqual({
      'default-src': "'self'",
      'script-src': "'self'",
      'connect-src': "'self'",
      'media-src': "'self' blob:",
      'img-src': "'self' data:",
      'font-src': "'self'",
      'style-src': "'self' 'unsafe-inline'",
      'object-src': "'none'",
      'base-uri': "'self'",
      'frame-ancestors': "'none'",
    });
    expect(csp.match(/blob:/g)).toHaveLength(1);
    expect(csp).not.toMatch(/unsafe-eval|\*/);
  });
});
