import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GAME_TONE } from './gameTone';

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const tokens = read('../styles/tokens.css');

function rootVar(name: string): string | undefined {
  const root = /:root\s*\{([\s\S]*?)\n\}/.exec(tokens)?.[1] ?? '';
  return new RegExp(`${name}:\\s*([^;]+);`).exec(root)?.[1]?.trim();
}

describe('design tokens', () => {
  it('uses the scandi palette (scandi-elementary.md 3절) and no green', () => {
    expect(rootVar('--color-bg')).toBe('#f6efe6');
    expect(rootVar('--color-ink')).toBe('#2d3a4a');
    expect(rootVar('--color-peach')).toBe('#f2b8a2');
    expect(rootVar('--color-sky')).toBe('#b9d3e6');
    expect(rootVar('--color-blush')).toBe('#e8b4bc');
    expect(rootVar('--color-butter')).toBe('#f3d98b');
    expect(tokens).not.toMatch(/m[i]nt/i);
  });

  it.each([
    '--color-bg',
    '--color-bg-sky',
    '--color-blush',
    '--color-sky',
    '--color-butter',
    '--color-blush',
    '--shadow-soft',
    '--font-display',
    '--font-body',
    '--button-depth',
    '--color-scrim',
    '--color-highlight',
    '--color-line',
    '--color-navy',
    '--color-navy-ink',
    '--color-navy-ink-soft',
    '--color-sky-text',
    '--border-card',
    '--border-card-strong',
    '--shadow-card',
  ])('defines %s', (name) => {
    expect(rootVar(name)).toBeTruthy();
  });

  it('uses the agreed radii and touch size', () => {
    expect(rootVar('--radius-card')).toBe('28px'); // 3~4 default; 1~2 = 32px, 5~6 = 24px in grade blocks
    expect(rootVar('--radius-button')).toBe('999px');
    expect(rootVar('--touch-min')).toBe('56px');
  });

  it('uses the 3an icon radius and press depth', () => {
    expect(rootVar('--radius-icon')).toBe('16px');
    expect(rootVar('--button-depth')).toBe('5px');
    expect(rootVar('--button-depth-pressed')).toBe('2px');
    expect(rootVar('--button-press-y')).toBe('3px');
    expect(rootVar('--border-card')).toBe('0 solid transparent'); // scandi: no card border
  });

  it('defines the dictation notebook colors (sentence-dictation-v2.md 9절)', () => {
    expect(rootVar('--paper')).toBe('#fffdf8');
    expect(rootVar('--rule')).toBe('#c3cbea');
    expect(rootVar('--rule-base')).toBe('var(--color-blush)');
    expect(rootVar('--rule-hint')).toBe('#c9bfe6');
    expect(rootVar('--ink-emph')).toBe('#b02f52');
  });

  it('uses Jua for display text', () => {
    expect(rootVar('--font-display')).toMatch(/^"Jua"/);
  });
});

describe('component styles use tokens, not hard-coded values', () => {
  const cssIn = (dir: string) =>
    readdirSync(new URL(dir, import.meta.url), { recursive: true })
      .map(String)
      .filter((f) => f.endsWith('.css'))
      .map((f) => [`${dir}${f}`, read(`${dir}${f}`)] as const);
  const componentCss = [...cssIn('../components/'), ...cssIn('../screens/')];
  // index.css may define derived variables in its :root block only.
  const indexCss = read('../index.css').replace(/:root\s*\{[\s\S]*?\n\}/, '');

  it.each([...componentCss, ['index.css', indexCss] as const])('%s has no literal colors', (_, css) => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).not.toMatch(/\brgba?\(/);
    expect(css).not.toMatch(/\bhsla?\(/);
  });

  it.each([...componentCss, ['index.css', indexCss] as const])('%s has no soft drop shadows (3an: borders instead)', (_, css) => {
    expect(css).not.toMatch(/var\(--shadow-soft\)/);
  });

  it.each([...componentCss, ['index.css', indexCss] as const])('%s uses token radii', (_, css) => {
    for (const m of css.matchAll(/border-radius:\s*([^;]+);/g)) {
      const value = m[1] ?? '';
      expect(value.startsWith('var(--radius-') || /^\d+px$/.test(value) && Number.parseInt(value, 10) <= 4).toBe(true);
    }
  });
});

describe('grade theme tokens (setup-and-grade-theme.md 2절)', () => {
  function gradeVars(grade: string): Record<string, string> {
    const block = new RegExp(`\\[data-grade="${grade}"\\]\\s*\\{([^}]*)\\}`).exec(tokens)?.[1] ?? '';
    return Object.fromEntries([...block.matchAll(/(--[a-z-]+):\s*([^;]+);/g)].map((m) => [m[1] ?? '', (m[2] ?? '').trim()]));
  }

  it.each([
    ['1-2', { '--radius-card': '32px', '--button-depth': '6px', '--button-depth-pressed': '2px', '--button-press-y': '4px', '--mascot-home-size': '96px', '--mascot-game-size': '88px', '--press-scale': '0.96', '--confetti-count': '12', '--spring-overshoot': '1.7', '--reward-star-scale': '1.25', '--text-word': 'clamp(2.75rem, 14vw, 4.5rem)', '--speaker-size': '120px', '--choice-emoji': '72px', '--advance-delay': '1500ms', '--jump-y': '-20px' }],
    ['3-4', { '--radius-card': '28px', '--button-depth': '5px', '--mascot-home-size': '80px', '--mascot-game-size': '72px', '--press-scale': '0.98', '--confetti-count': '10', '--spring-overshoot': '1.56', '--reward-star-scale': '1', '--text-word': 'clamp(2.5rem, 12vw, 4rem)', '--speaker-size': '112px', '--choice-emoji': '64px', '--advance-delay': '1300ms', '--jump-y': '-16px' }],
    ['5-6', { '--radius-card': '24px', '--button-depth': '0px', '--button-depth-pressed': '0px', '--button-press-y': '0px', '--btn-primary-face': 'var(--color-ink)', '--btn-primary-ink': '#ffffff', '--font-title': '"Pretendard", "Pretendard Variable", -apple-system, "Apple SD Gothic Neo", "Malgun Gothic", system-ui, sans-serif', '--font-word': '"Figtree Variable", "Figtree", "Pretendard", "Pretendard Variable", -apple-system, system-ui, sans-serif', '--shape-a': 'var(--color-butter)', '--shape-b': 'var(--color-sky)', '--shape-c': 'transparent', '--mascot-home-size': '64px', '--mascot-game-size': '56px', '--press-scale': '0.99', '--confetti-count': '6', '--spring-overshoot': '1.3', '--reward-star-scale': '0.9', '--text-word': 'clamp(2.25rem, 10vw, 3.5rem)', '--speaker-size': '112px', '--choice-emoji': '56px', '--advance-delay': '1100ms', '--jump-y': '-8px' }],
  ])('grade %s overrides only the theme values', (grade, expected) => {
    expect(gradeVars(grade)).toEqual(expected);
  });

  it.each(['1-2', '3-4', '5-6'] as const)('grade %s: GAME_TONE timings match --advance-delay and --jump-y', (grade) => {
    const vars = gradeVars(grade);
    expect(vars['--advance-delay']).toBe(`${GAME_TONE[grade].advanceMs}ms`);
    expect(vars['--jump-y']).toBe(`${GAME_TONE[grade].jumpY}px`);
  });

  it('streak tokens (streak-screens.md 5절): 3~4 default at :root, grade overrides in their own blocks', () => {
    expect(rootVar('--streak-flame-size')).toBe('28px');
    expect(rootVar('--streak-cell-size')).toBe('28px');
    expect(rootVar('--streak-bar-height')).toBe('8px');
    expect(rootVar('--streak-number-size')).toBe('28px');
    expect(rootVar('--dur-flame-idle')).toBe('2400ms');
    expect(rootVar('--streak-pop-scale')).toBe('1.25');
    const later = (grade: string) => {
      const blocks = [...tokens.matchAll(new RegExp(`\\[data-grade="${grade}"\\]\\s*\\{([^}]*)\\}`, 'g'))].map((m) => m[1] ?? '');
      return Object.fromEntries(blocks.flatMap((b) => [...b.matchAll(/(--streak-[a-z-]+):\s*([^;]+);/g)].map((m) => [m[1] ?? '', (m[2] ?? '').trim()])));
    };
    expect(later('1-2')).toEqual({ '--streak-flame-size': '40px', '--streak-cell-size': '32px', '--streak-number-size': '48px' });
    expect(later('3-4')).toEqual({});
    expect(later('5-6')).toEqual({ '--streak-flame-size': '24px', '--streak-cell-size': '0px', '--streak-number-size': '20px', '--streak-pop-scale': '1.12' });
  });

  it('first-game tokens exist at :root', () => {
    expect(rootVar('--cta-height')).toBe('92px');
    expect(rootVar('--dur-ambient')).toBe('4000ms');
    expect(rootVar('--speaker-size')).toBe('112px');
  });

  it('falls back to the 3-4 values without data-grade, and the spring curve follows the grade', () => {
    expect(rootVar('--mascot-home-size')).toBe('80px');
    expect(rootVar('--mascot-game-size')).toBe('72px');
    expect(rootVar('--spring-overshoot')).toBe('1.56');
    expect(rootVar('--ease-spring')).toBe('cubic-bezier(0.34, var(--spring-overshoot), 0.64, 1)');
  });

  it('reduced motion neutralizes press and star scale after the grade rules', () => {
    const reduced = tokens.slice(tokens.indexOf('@media (prefers-reduced-motion'));
    expect(tokens.indexOf('@media (prefers-reduced-motion')).toBeGreaterThan(tokens.indexOf('[data-grade="5-6"]'));
    expect(reduced).toMatch(/--press-scale:\s*1;/);
    expect(reduced).toMatch(/--reward-star-scale:\s*1;/);
  });
});
