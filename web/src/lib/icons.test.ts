import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ICON_NAMES, iconMarkup } from './icons';

describe('icon set', () => {
  it('ICON_NAMES matches the files in assets/icons exactly', () => {
    const files = readdirSync(new URL('../assets/icons/', import.meta.url))
      .filter((f) => f.endsWith('.svg'))
      .map((f) => f.replace(/\.svg$/, ''))
      .sort();
    expect([...ICON_NAMES].sort()).toEqual(files);
  });

  it.each(ICON_NAMES.filter((n) => n !== 'flame'))('%s is a 24px-grid, stroke-2, currentColor, decorative SVG', (name) => {
    const svg = iconMarkup(name) ?? '';
    expect(svg).toMatch(/viewBox="0 0 24 24"/);
    expect(svg).toMatch(/stroke="currentColor"/);
    expect(svg).toMatch(/stroke-width="2"/);
    expect(svg).toMatch(/stroke-linecap="round"/);
    expect(svg).toMatch(/aria-hidden="true"/);
    expect(svg).not.toMatch(/<script|on\w+=|href=/i);
  });

  // flame is a filled (two-layer) icon: outer follows currentColor, the core is colored by CSS.
  it('flame is a 24px-grid, currentColor-filled, decorative SVG with outer and core layers', () => {
    const svg = iconMarkup('flame') ?? '';
    expect(svg).toMatch(/viewBox="0 0 24 24"/);
    expect(svg).toMatch(/class="flame-outer" fill="currentColor"/);
    expect(svg).toMatch(/class="flame-core"/);
    // the design rule (24px grid, 2px line) still holds at the root so shared icon checks see stroke-width 2
    expect(svg).toMatch(/<svg[^>]*stroke-width="2"/);
    expect(svg).not.toMatch(/class="flame-(outer|core)"[^>]*stroke="(?!none)/);
    expect(svg).toMatch(/aria-hidden="true"/);
    expect(svg).not.toMatch(/<script|on\w+=|href=/i);
  });
});
