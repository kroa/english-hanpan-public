import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { composeMascotSvg, wearInner } from './mascotWear';

const dir = (rel: string) => new URL(rel, import.meta.url);
const read = (rel: string) => readFileSync(dir(rel), 'utf8');
const FACES = ['default', 'happy', 'retry', 'sleep', 'surprised', 'think'];
const SLOTS = ['neck', 'face', 'head', 'hand'] as const;
const wearFiles = readdirSync(dir('../assets/mascot/wear/')).filter((f) => f.endsWith('.svg'));

describe('expression SVGs carry the four slots', () => {
  it.each(FACES)('%s: empty slot groups sit at the end of the inner (translate) group, scarf has its class', (face) => {
    const svg = read(`../assets/mascot/${face}.svg`).trimEnd();
    const tail = svg.slice(svg.indexOf('<g class="mascot-slot-neck">'));
    expect(tail).toBe(
      '<g class="mascot-slot-neck"></g><g class="mascot-slot-face"></g><g class="mascot-slot-head"></g><g class="mascot-slot-hand"></g></g></g></svg>',
    );
    expect(svg).toContain('<g id="scarf" class="mascot-scarf">');
    // the slots come after the mouth, so they paint over eyes and mouth but move with the body group
    expect(svg.indexOf('mascot-slot-neck')).toBeGreaterThan(svg.indexOf('id="mouth"'));
  });
});

describe('wear drawings (docs/design/decorate.md 1절)', () => {
  it('has the 25 wear files', () => {
    expect(wearFiles).toHaveLength(25);
  });
  it.each(wearFiles)('%s: viewBox 200, small, no filter/mask/clipPath, no script', (file) => {
    const svg = read(`../assets/mascot/wear/${file}`);
    expect(svg).toContain('viewBox="0 0 200 200"');
    expect(svg.length).toBeLessThanOrEqual(2048);
    expect((svg.match(/<(path|rect|circle|ellipse|g|line|polygon)\b/g) ?? []).length).toBeLessThanOrEqual(40);
    expect(svg).not.toMatch(/<(filter|mask|clipPath|script|image|foreignObject)|\son\w+=|href=/i);
  });
});

describe('composeMascotSvg', () => {
  const base = read('../assets/mascot/default.svg');
  const piece = '<circle cx="1" cy="2" r="3"/>';

  it('puts a piece into its own slot only', () => {
    const out = composeMascotSvg(base, { head: piece });
    expect(out).toContain(`<g class="mascot-slot-head">${piece}</g>`);
    expect(out).toContain('<g class="mascot-slot-face"></g>');
    expect(out.length).toBe(base.length + piece.length);
  });

  it('leaves the base unchanged with no pieces, empty pieces, or a base without slots', () => {
    expect(composeMascotSvg(base, {})).toBe(base);
    expect(composeMascotSvg(base, { head: '' })).toBe(base);
    expect(composeMascotSvg('<svg></svg>', { head: piece })).toBe('<svg></svg>');
  });

  it('does not treat $ patterns in a piece as replacement tokens', () => {
    expect(composeMascotSvg(base, { head: '<text>$&$1</text>' })).toContain('<text>$&$1</text>');
  });

  it.each(FACES)('%s: all four slots filled with real items stays one well-formed tail', (face) => {
    const faceSvg = read(`../assets/mascot/${face}.svg`).trimEnd();
    const pieces = {
      head: wearInner(read('../assets/mascot/wear/head-party.svg')),
      face: wearInner(read('../assets/mascot/wear/face-sun.svg')),
      neck: wearInner(read('../assets/mascot/wear/neck-bowtie.svg')),
      hand: wearInner(read('../assets/mascot/wear/hand-balloon.svg')),
    };
    const out = composeMascotSvg(faceSvg, pieces);
    for (const slot of SLOTS) expect(out).toContain(`<g class="mascot-slot-${slot}"><`);
    expect(out.endsWith('</g></g></g></svg>')).toBe(true);
    expect((out.match(/<g\b/g) ?? []).length).toBe((out.match(/<\/g>/g) ?? []).length);
  });
});

describe('wearInner', () => {
  it('drops the outer svg, the title and ids', () => {
    expect(wearInner('<svg xmlns="x" viewBox="0 0 200 200" role="img"><title>t</title><path id="a" d="M0 0"/></svg>\n')).toBe('<path d="M0 0"/>');
  });
});
