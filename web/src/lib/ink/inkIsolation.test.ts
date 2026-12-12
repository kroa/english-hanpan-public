/**
 * Handwriting never leaves the screen's memory (ADR 0018 4절 5항, 보안 정책). The lint rules can be switched off; this scan of
 * the web/ sources runs in CI anyway: (가) no canvas/image export call anywhere, (나) no eslint-disable that turns off the
 * guarding rules, (다) only the dictation screen (and the handwriting modules themselves, and tests) import lib/ink or
 * components/notebook, and lib/ink does not import lib/game.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const here = dirname(fileURLToPath(import.meta.url));
const SRC = resolve(here, '../..');
const WEB = resolve(SRC, '..');
const SELF = fileURLToPath(import.meta.url);

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    if (name === 'node_modules' || name.startsWith('.') || name.startsWith('test-results') || name === 'public') return [];
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return walk(full);
    return /\.(ts|tsx|js|mjs)$/.test(name) ? [full] : [];
  });
}

const FILES = [...walk(SRC), ...walk(join(WEB, 'e2e')), ...readdirSync(WEB).filter((f) => f.endsWith('.ts')).map((f) => join(WEB, f))];
const rel = (file: string) => relative(WEB, file).split(sep).join('/');
const read = (file: string) => readFileSync(file, 'utf8');

const INK_DIR = join(SRC, 'lib', 'ink');
const NOTEBOOK_DIR = join(SRC, 'components', 'notebook');
const inside = (file: string, dir: string) => file === dir || file.startsWith(dir + sep);
const isInkFile = (file: string) => inside(file, INK_DIR) || inside(file, NOTEBOOK_DIR) || /^src\/screens\/.*\/?Dictation[^/]*\.tsx?$/.test(rel(file));
const isTest = (file: string) => /\.test\.tsx?$/.test(file);

// Built from parts so this file does not contain the names it looks for.
const EXPORT_NAMES = [
  ['to', 'DataURL'],
  ['to', 'Blob'],
  ['get', 'ImageData'],
  ['convert', 'ToBlob'],
  ['transfer', 'ToImageBitmap'],
  ['capture', 'Stream'],
  ['create', 'ImageBitmap'],
  ['Offscreen', 'Canvas'],
  ['Image', 'Capture'],
].map(([a, b]) => `${a ?? ''}${b ?? ''}`);
const EXPORT_PATTERN = new RegExp(`\\b(${EXPORT_NAMES.join('|')})\\b`);

const GUARD_RULES = /no-restricted-(properties|globals|imports)|no-console/;
const DISABLE = /eslint-disable(?:-next-line|-line)?([^\n*]*)/g;

/** Every module specifier a file imports (static, dynamic, side-effect and re-exports). */
function specifiers(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)) if (m[1]) out.push(m[1]);
  return out;
}
const resolved = (file: string, spec: string) => (spec.startsWith('.') ? resolve(dirname(file), spec) : spec);

describe('handwriting isolation (ADR 0018 4절)', () => {
  it('scans a real source tree', () => {
    expect(FILES.length).toBeGreaterThan(100);
    expect(FILES.some((f) => inside(f, INK_DIR))).toBe(true);
  });

  it('(가) no canvas or image export call anywhere in web/', () => {
    const hits = FILES.filter((f) => f !== SELF && EXPORT_PATTERN.test(read(f))).map(rel);
    expect(hits).toEqual([]);
  });

  it('(나) no eslint-disable turns off the guarding rules; handwriting files have no eslint-disable at all', () => {
    const problems: string[] = [];
    for (const f of FILES.filter((x) => x !== SELF)) {
      for (const m of read(f).matchAll(DISABLE)) {
        const rules = (m[1] ?? '').split('--')[0]?.trim() ?? '';
        if (rules === '') problems.push(`${rel(f)}: disables every rule`);
        else if (GUARD_RULES.test(rules)) problems.push(`${rel(f)}: ${rules}`);
        else if (isInkFile(f)) problems.push(`${rel(f)}: eslint-disable in a handwriting file`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('(다) lib/ink and components/notebook are imported only by the dictation screen, each other and tests', () => {
    const bad: string[] = [];
    for (const f of FILES) {
      if (isInkFile(f) || isTest(f)) continue;
      for (const spec of specifiers(read(f))) {
        const target = resolved(f, spec);
        if (inside(target, INK_DIR) || inside(target, NOTEBOOK_DIR) || /(^|\/)(lib\/ink|components\/notebook)(\/|$)/.test(spec)) {
          bad.push(`${rel(f)} -> ${spec}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it('lib/ink does not import lib/game, storage, api, billing or sound', () => {
    const bad: string[] = [];
    for (const f of FILES.filter((x) => inside(x, INK_DIR))) {
      for (const spec of specifiers(read(f))) {
        const target = resolved(f, spec);
        if (['lib/game', 'storage', 'api', 'billing', 'sound'].some((d) => inside(target, join(SRC, ...d.split('/'))))) bad.push(`${rel(f)} -> ${spec}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('the scan itself catches a planted export call, a disable comment and a stray import', () => {
    expect(EXPORT_PATTERN.test(`canvas.${EXPORT_NAMES[0] ?? ''}()`)).toBe(true);
    expect(EXPORT_PATTERN.test('const myToDataURLs = 1')).toBe(false);
    const comment = ['// eslint', 'disable-next-line no-restricted-properties'].join('-');
    const found = [...comment.matchAll(DISABLE)].map((m) => m[1]?.trim());
    expect(found).toEqual(['no-restricted-properties']);
    expect(specifiers("import { x } from '../lib/ink/ink';\nconst y = await import('./components/notebook/InkView');")).toEqual([
      '../lib/ink/ink',
      './components/notebook/InkView',
    ]);
  });
});
