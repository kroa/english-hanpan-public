import defaultFace from '../assets/mascot/default.svg?raw';
import happy from '../assets/mascot/happy.svg?raw';
import retry from '../assets/mascot/retry.svg?raw';
import sleep from '../assets/mascot/sleep.svg?raw';
import surprised from '../assets/mascot/surprised.svg?raw';
import think from '../assets/mascot/think.svg?raw';
import type { WearSlot } from '../data/decorSchema';
import { composeMascotSvg } from '../lib/mascotWear';
import { wearArtOf } from './mascotWearArt';
import './Mascot.css';

/** The puppy 몽글 (씩씩몽글, T114). `cheer` is kept for callers and draws the happy face; retry = "다시 해보자", think = listening. */
export type MascotExpression = 'default' | 'happy' | 'cheer' | 'retry' | 'think' | 'surprised' | 'sleep';

/** ids would be duplicated when several mascots are inlined; classes carry the animation hooks. */
const stripIds = (svg: string) => svg.replace(/\sid="[^"]*"/g, '');

const SVGS: Readonly<Record<MascotExpression, string>> = {
  default: stripIds(defaultFace),
  happy: stripIds(happy),
  cheer: stripIds(happy),
  retry: stripIds(retry),
  think: stripIds(think),
  surprised: stripIds(surprised),
  sleep: stripIds(sleep),
};

/** What Mongle wears: item id per slot (ADR 0014 5절). Empty or missing = the plain look, output unchanged. */
export type MascotWear = Readonly<Partial<Record<WearSlot, string>>>;

const cache = new Map<string, string>();

function dressed(expression: MascotExpression, wear: MascotWear | undefined): string {
  const pieces: Partial<Record<WearSlot, string>> = {};
  for (const slot of ['head', 'face', 'neck', 'hand'] as const) {
    const id = wear?.[slot];
    const art = id === undefined ? undefined : wearArtOf(id);
    if (art !== undefined) pieces[slot] = art;
  }
  const key = `${expression}|${pieces.head ? wear?.head : ''}|${pieces.face ? wear?.face : ''}|${pieces.neck ? wear?.neck : ''}|${pieces.hand ? wear?.hand : ''}`;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const svg = composeMascotSvg(SVGS[expression], pieces);
  cache.set(key, svg);
  return svg;
}

interface MascotProps {
  expression?: MascotExpression;
  /** px number or a CSS length such as `var(--mascot-home-size)`. */
  size?: number | string;
  /** Breathing + blinking idle loop. */
  idle?: boolean;
  /** Worn items (item ids). Only ids with a drawing show; everything else is ignored. */
  wear?: MascotWear;
}

/** Inline SVG (our own asset, not user content), so CSS can animate its parts. The SVG carries role="img" and a label. */
export function Mascot({ expression = 'default', size = 120, idle = true, wear }: MascotProps) {
  const neckWorn = wear?.neck !== undefined && wearArtOf(wear.neck) !== undefined;
  return (
    <span
      className={`mascot mascot--${expression}${idle ? ' mascot--idle' : ''}${neckWorn ? ' mascot--neck-worn' : ''}`}
      data-expression={expression}
      style={{ width: size, height: size }}
      dangerouslySetInnerHTML={{ __html: dressed(expression, wear) }}
    />
  );
}
