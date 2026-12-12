import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SUPPORT_LINKS, hasSupportLinks } from './support';

describe('support links (acceptance 26: no support card in the 1st release)', () => {
  it('are empty for now, so the card is hidden', () => {
    expect(Object.values(SUPPORT_LINKS).join('')).toBe('');
    expect(hasSupportLinks()).toBe(false);
  });
  it('only https links count', () => {
    expect(hasSupportLinks({ a: '', b: 'http://x' })).toBe(false);
    expect(hasSupportLinks({ a: '', b: 'https://example.com/x' })).toBe(true);
  });
  it('no screen imports the support config (acceptance 27: nothing about support on child screens)', () => {
    const root = join(__dirname, '..');
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, e.name);
        if (e.isDirectory()) walk(p);
        else if (/\.tsx?$/.test(e.name) && !p.includes(join('src', 'config')) && readFileSync(p, 'utf8').includes('config/support')) hits.push(p);
      }
    };
    walk(root);
    expect(hits).toEqual([]);
  });
});
