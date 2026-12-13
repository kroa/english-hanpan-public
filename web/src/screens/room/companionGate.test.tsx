import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AGE_BANDS, isElementary } from '../../lib/ageBand';
import { CompanionVisit } from './CompanionVisit';
import { RoomCompanion } from './RoomCompanion';

/** T174a: elementary profiles never render the companion (the component itself returns nothing). */
const ELEM = AGE_BANDS.filter(isElementary);

describe('elementary render block', () => {
  it.each(ELEM)('RoomCompanion renders nothing for %s in every spot', (band) => {
    for (const spot of ['none', 'bed', 'beside'] as const) {
      expect(renderToStaticMarkup(<RoomCompanion band={band} spot={spot} expression="default" />)).toBe('');
    }
  });
  it.each(ELEM)('CompanionVisit renders nothing for %s even when open', (band) => {
    expect(renderToStaticMarkup(<CompanionVisit band={band} open onDone={() => undefined} />)).toBe('');
  });
  it.each(['middle', 'high', 'adult'] as const)('RoomCompanion draws the dog for %s', (band) => {
    const html = renderToStaticMarkup(<RoomCompanion band={band} spot="beside" expression="default" />);
    expect(html).toContain('data-testid="room-companion"');
    expect(html).toContain('aria-label="단짝 강아지"');
  });
  it('companion art is imported only by the room companion files', () => {
    const srcRoot = new URL('../../', import.meta.url);
    const hits: string[] = [];
    const walk = (dir: URL) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        const child = new URL(e.name + (e.isDirectory() ? '/' : ''), dir);
        if (e.isDirectory()) walk(child);
        else if (/\.tsx?$/.test(e.name) && !e.name.includes('.test.') && /companion\/Companion['"]/.test(readFileSync(child, 'utf8'))) hits.push(e.name);
      }
    };
    walk(srcRoot);
    expect(hits.sort()).toEqual(['CompanionVisit.tsx', 'RoomCompanion.tsx']);
  });
});

describe('PWA and public files', () => {
  const pub = new URL('../../../public/', import.meta.url);
  it('has no service worker cache and no companion text in the manifest', () => {
    expect(existsSync(new URL('sw.js', pub))).toBe(false);
    expect(readFileSync(new URL('manifest.webmanifest', pub), 'utf8')).not.toContain('단짝');
  });
});
