/**
 * Letter helpers shared by the spelling and dictation games (ADR 0013 7절, spelling-game.md 3·2절). Pure: no React,
 * no Math.random (an Rng comes in, so the same seed makes the same round).
 */
import type { Word } from '../../data/schema';
import { shuffle, type Rng } from '../random';

/** A word a letter game can use: lowercase a-z only (no space, hyphen, apostrophe, dot, digit, capital). */
export function isPlainWord(text: string): boolean {
  return /^[a-z]+$/.test(text);
}

/** Letters that look or sound like each other; extra tiles take these first (b/d, p/q, m/n, a/e ...). */
const CONFUSABLE: Readonly<Record<string, string>> = {
  a: 'eo',
  b: 'dpq',
  c: 'eo',
  d: 'bpq',
  e: 'ac',
  f: 'tr',
  g: 'qy',
  h: 'nb',
  i: 'lj',
  j: 'iy',
  k: 'xc',
  l: 'it',
  m: 'nw',
  n: 'mh',
  o: 'ac',
  p: 'qbd',
  q: 'pg',
  r: 'nf',
  s: 'zc',
  t: 'fl',
  u: 'nv',
  v: 'uw',
  w: 'vm',
  x: 'kz',
  y: 'gj',
  z: 'sx',
};

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz';

/**
 * `count` extra letters that are NOT in the word: the confusable ones first, then any other letter. No letter twice.
 * The answer's own letters never come back as extras (spelling-game.md S9).
 */
export function decoyLetters(word: string, count: number, rng: Rng): string[] {
  if (count <= 0) return [];
  const inWord = new Set(Array.from(word));
  const picked: string[] = [];
  const take = (pool: readonly string[]) => {
    for (const ch of pool) {
      if (picked.length >= count) return;
      if (!inWord.has(ch) && !picked.includes(ch)) picked.push(ch);
    }
  };
  take(shuffle([...new Set(Array.from(word).flatMap((ch) => Array.from(CONFUSABLE[ch] ?? '')))], rng));
  take(shuffle(Array.from(ALPHABET), rng));
  return picked;
}

export interface LengthRange {
  readonly min: number;
  readonly max: number;
}

/**
 * The ranges to try in order: the grade's own, then one letter longer, then one shorter too, then two longer
 * (spelling-game.md 3절: "위 +1, 아래 -1 순서로 한 칸씩 넓힌다"). Lengths never go below 2.
 */
export function widenedRanges(base: LengthRange): readonly LengthRange[] {
  const steps: readonly [number, number][] = [
    [0, 0],
    [0, 1],
    [-1, 1],
    [-1, 2],
  ];
  return steps.map(([lo, hi]) => ({ min: Math.max(2, base.min + lo), max: base.max + hi }));
}

/** A picture-game word that a letter game can use: picture + emoji + plain a-z spelling. */
export function letterWordOk(w: Word): boolean {
  return w.pictureOk && typeof w.emoji === 'string' && w.emoji.length > 0 && isPlainWord(w.word);
}

export interface BlankPlan {
  /** Letters already in place (from the front). */
  readonly prefilled: number;
  /** Letters the child places. */
  readonly blanks: number;
}

/**
 * How many letters are filled in for the child. `maxBlanks` caps the child's work; the missing letters are filled from the
 * front. `fixFirst` always fills the first letter (1~3학년).
 */
export function planBlanks(length: number, maxBlanks: number, fixFirst: boolean): BlankPlan {
  const room = fixFirst ? Math.max(0, length - 1) : length;
  const blanks = Math.max(1, Math.min(room, maxBlanks));
  return { prefilled: length - blanks, blanks };
}
