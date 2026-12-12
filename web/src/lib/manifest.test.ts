import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const pub = (p: string) => new URL(`../../public/${p}`, import.meta.url);
const manifest = JSON.parse(readFileSync(pub('manifest.webmanifest'), 'utf8')) as Record<string, unknown> & {
  icons: { src: string; sizes: string; type: string; purpose?: string }[];
};
const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const tokens = readFileSync(new URL('../styles/tokens.css', import.meta.url), 'utf8');

describe('web app manifest (T28a)', () => {
  it('names the app and starts at the root, standalone', () => {
    expect(manifest).toMatchObject({ name: '영어한판', short_name: '영어한판', start_url: '/', scope: '/', display: 'standalone' });
  });
  it('uses the cream and navy tokens', () => {
    expect(tokens).toContain(`--color-bg: ${String(manifest.background_color)};`);
    expect(tokens).toContain(`--color-navy: ${String(manifest.theme_color)};`);
  });
  it('registers 192 + 512 (any) and a separate 512 maskable icon, all existing same-origin files', () => {
    expect(manifest.icons.map((i) => [i.src, i.sizes, i.purpose])).toEqual([
      ['/icons/app-icon-192.png', '192x192', 'any'],
      ['/icons/app-icon-512.png', '512x512', 'any'],
      ['/icons/app-icon-maskable-512.png', '512x512', 'maskable'],
    ]);
    for (const icon of manifest.icons) {
      expect(icon.src.startsWith('/')).toBe(true);
      expect(existsSync(pub(icon.src.slice(1)))).toBe(true);
    }
  });
  it('index.html links the manifest, the apple touch icon and a theme color', () => {
    expect(html).toContain('<link rel="manifest" href="/manifest.webmanifest" />');
    expect(html).toContain('<link rel="apple-touch-icon" href="/icons/apple-touch-icon-180.png" />');
    expect(html).toContain(`<meta name="theme-color" content="${String(manifest.theme_color)}" />`);
    expect(existsSync(pub('icons/apple-touch-icon-180.png'))).toBe(true);
  });
  it('no service worker is registered (보안 정책)', () => {
    expect(existsSync(pub('sw.js'))).toBe(false);
    expect(readFileSync(new URL('../main.tsx', import.meta.url), 'utf8')).not.toContain('serviceWorker');
  });
});
