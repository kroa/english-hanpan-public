import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** T114: the puppy 몽글 (씩씩몽글 캐러멜 B안). Drawings are our own, with no wings and a round medal (policy condition). */
const dir = new URL('../assets/mascot/', import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith('.svg')).sort();
const read = (f: string) => readFileSync(new URL(f, dir), 'utf8');
const pub = (p: string) => new URL(`../../public/${p}`, import.meta.url);

describe('mascot drawings', () => {
  it('has the six faces the app uses', () => {
    expect(files).toEqual(['default.svg', 'happy.svg', 'retry.svg', 'sleep.svg', 'surprised.svg', 'think.svg']);
  });

  it.each(files)('%s: 200 grid, accessible name, animation groups, no wing, no external reference', (f) => {
    const svg = read(f);
    expect(svg).toMatch(/viewBox="0 0 200 200"/);
    expect(svg).toMatch(/role="img" aria-label="몽글[^"]+"/);
    expect(svg).toMatch(/class="mascot-body"/);
    expect(svg).toMatch(/class="mascot-eyes"/);
    expect(svg).toMatch(/class="mascot-ear-l"/);
    expect(svg).toMatch(/class="mascot-ear-r"/);
    expect(svg).toMatch(/class="mascot-tail"/);
    expect(svg).not.toMatch(/wing/i);
    expect(svg).not.toMatch(/<script|<image|href=|url\(|on\w+=/i);
  });

  it.each(files.filter((f) => !['sleep.svg', 'surprised.svg'].includes(f)))('%s: the medal stays a round circle', (f) => {
    expect(read(f)).toMatch(/<circle id="medal"/);
  });

  it('uses the decided colours and no sunshine yellow', () => {
    const svg = read('default.svg');
    for (const colour of ['#d9a46a', '#c08650', '#fff1d6', '#b9d3e6', '#e8b4bc', '#2d3a4a']) expect(svg).toContain(colour);
    expect(svg).not.toContain('#f3d98b');
  });
});

describe('app icons (PNG sizes)', () => {
  const size = (p: string) => {
    const buf = readFileSync(pub(p));
    expect(buf.subarray(1, 4).toString()).toBe('PNG');
    return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
  };
  it.each([
    ['icons/app-icon-192.png', 192],
    ['icons/app-icon-512.png', 512],
    ['icons/app-icon-maskable-512.png', 512],
    ['icons/apple-touch-icon-180.png', 180],
  ] as const)('%s is %i px square', (p, n) => {
    expect(size(p)).toEqual([n, n]);
  });
  it('the favicon is the puppy face, not the old bird', () => {
    const svg = readFileSync(pub('favicon.svg'), 'utf8');
    expect(svg).toContain('mascot-ear-l');
    expect(svg).not.toMatch(/wing/i);
  });
});
