/**
 * Wearing and placing decor (ADR 0014 4절). Pure. Stored values are shape-checked only (storage/schema.ts); what is really
 * owned and fits its slot is decided here, at use time (resolveOutfit / resolveRoom), so screens never draw a stored value.
 */
import type { PalOutfitKey } from '../data/companion/companionSchema';
import { isWearSlot, WEAR_SLOTS, type DecorDef, type RoomKind, type WearSlot } from '../data/decorSchema';
import { ownsDecor } from './decor';
import type { Progress } from './learning';

export interface RoomState {
  /** Background id; absent = the default cream room. */
  readonly bg?: string;
  /** Three spots (left, middle, right). */
  readonly furniture: readonly (string | null)[];
  /** Two spots. */
  readonly wall: readonly (string | null)[];
  /** Two spots. */
  readonly floor: readonly (string | null)[];
}

export type Outfit = Readonly<Partial<Record<WearSlot | PalOutfitKey, string>>>;

/** Spots per room kind (the background is one item, not a spot). */
export const ROOM_SPOTS = { furniture: 3, wall: 2, floor: 2 } as const;
export type SpotKind = keyof typeof ROOM_SPOTS;

export const isSpotKind = (kind: RoomKind | WearSlot): kind is SpotKind => kind === 'furniture' || kind === 'wall' || kind === 'floor';

export function emptyRoom(): RoomState {
  return { furniture: [null, null, null], wall: [null, null], floor: [null, null] };
}

export type ResolvedOutfit = Readonly<Partial<Record<WearSlot, DecorDef>>>;
export interface ResolvedRoom {
  /** Always a background: the default cream room when the stored one is missing, not owned or not a background. */
  readonly bg: DecorDef | null;
  readonly furniture: readonly (DecorDef | null)[];
  readonly wall: readonly (DecorDef | null)[];
  readonly floor: readonly (DecorDef | null)[];
}

const byId = (catalog: readonly DecorDef[]): ReadonlyMap<string, DecorDef> => new Map(catalog.map((d) => [d.id, d]));

/** What Mongle really wears: owned items in the right slot only. Everything else counts as empty (D16). */
export function resolveOutfit(progress: Progress, catalog: readonly DecorDef[]): ResolvedOutfit {
  const map = byId(catalog);
  const out: Partial<Record<WearSlot, DecorDef>> = {};
  for (const slot of WEAR_SLOTS) {
    const id = progress.outfit?.[slot];
    const def = typeof id === 'string' ? map.get(id) : undefined;
    if (def && def.kind === slot && ownsDecor(progress, def)) out[slot] = def;
  }
  return out;
}

/** What the room really shows: owned items of the right kind, each id once (first spot wins). */
export function resolveRoom(progress: Progress, catalog: readonly DecorDef[]): ResolvedRoom {
  const map = byId(catalog);
  const room = progress.room;
  const fallback = catalog.find((d) => d.source.by === 'default' && d.kind === 'bg') ?? null;
  const bgDef = room?.bg === undefined ? undefined : map.get(room.bg);
  const bg = bgDef && bgDef.kind === 'bg' && ownsDecor(progress, bgDef) ? bgDef : fallback;
  const seen = new Set<string>();
  const spots = (kind: SpotKind): (DecorDef | null)[] =>
    Array.from({ length: ROOM_SPOTS[kind] }, (_, i) => {
      const list: unknown = room?.[kind];
      const id: unknown = Array.isArray(list) ? (list as unknown[])[i] : undefined;
      const def = typeof id === 'string' ? map.get(id) : undefined;
      if (!def || def.kind !== kind || !ownsDecor(progress, def) || seen.has(def.id)) return null;
      seen.add(def.id);
      return def;
    });
  return { bg, furniture: spots('furniture'), wall: spots('wall'), floor: spots('floor') };
}

/** Tap the same item again to take it off; any other item of the slot replaces the old one. */
export function toggleWear(outfit: Outfit | undefined, def: DecorDef): Outfit {
  if (!isWearSlot(def.kind)) return outfit ?? {};
  const rest = Object.fromEntries(Object.entries(outfit ?? {}).filter(([slot]) => slot !== def.kind));
  return outfit?.[def.kind] === def.id ? rest : { ...rest, [def.kind]: def.id };
}

export const clearOutfit = (): Outfit => ({});

const fit = (list: readonly (string | null)[] | undefined, length: number): (string | null)[] =>
  Array.from({ length }, (_, i) => list?.[i] ?? null);

/**
 * Puts an item on a spot. The same id on another spot moves (D11). With `owner`, an item that record does not own is refused
 * (the room screen offers owned items only; this is a second line of defence).
 */
export function placeInRoom(room: RoomState | undefined, def: DecorDef, index: number, owner?: Progress): RoomState {
  const base = room ?? emptyRoom();
  if (!isSpotKind(def.kind) || (owner !== undefined && !ownsDecor(owner, def))) return base;
  const length = ROOM_SPOTS[def.kind];
  if (!Number.isInteger(index) || index < 0 || index >= length) return base;
  const spots = fit(base[def.kind], length).map((id) => (id === def.id ? null : id));
  spots[index] = def.id;
  return { ...base, [def.kind]: spots };
}

export function clearRoomSlot(room: RoomState | undefined, kind: SpotKind, index: number): RoomState {
  const base = room ?? emptyRoom();
  const spots = fit(base[kind], ROOM_SPOTS[kind]);
  if (index >= 0 && index < spots.length) spots[index] = null;
  return { ...base, [kind]: spots };
}

/** Sets the background; choosing the default room removes the stored one (D12). `owner`: refuse an item that record does not own. */
export function setBackground(room: RoomState | undefined, def: DecorDef, owner?: Progress): RoomState {
  const base = room ?? emptyRoom();
  if (def.kind !== 'bg' || (owner !== undefined && !ownsDecor(owner, def))) return base;
  const plain: RoomState = { furniture: base.furniture, wall: base.wall, floor: base.floor };
  return def.source.by === 'default' ? plain : { ...plain, bg: def.id };
}

/** "입어보기": puts the new wear items on, the first one of each slot (the closet then shows the result). */
export function wearNewItems(outfit: Outfit | undefined, items: readonly DecorDef[]): Outfit {
  const next: Partial<Record<WearSlot | PalOutfitKey, string>> = { ...outfit };
  const done = new Set<WearSlot>();
  for (const def of items) {
    if (isWearSlot(def.kind) && !done.has(def.kind)) {
      next[def.kind] = def.id;
      done.add(def.kind);
    }
  }
  return next;
}

/**
 * "방에 놓기": a background replaces the current one; a prop goes to the first empty spot of its kind and stays out of the
 * room when every spot is taken (nothing is pushed out). Wear items are ignored.
 */
export function placeNewItems(room: RoomState | undefined, items: readonly DecorDef[], owner?: Progress): RoomState {
  let next = room ?? emptyRoom();
  for (const def of items) {
    if (def.kind === 'bg') {
      next = setBackground(next, def, owner);
    } else if (isSpotKind(def.kind)) {
      const spots = fit(next[def.kind], ROOM_SPOTS[def.kind]);
      const index = spots.indexOf(null);
      if (index !== -1 && !spots.includes(def.id)) next = placeInRoom(next, def, index, owner);
    }
  }
  return next;
}

/** Takes ids off the "new" list; no ids = everything. Returns the same object when nothing changes. */
export function markItemsSeen(progress: Progress, ids?: readonly string[]): Progress {
  const list = progress.unseenItems;
  if (list === undefined || list.length === 0) return progress;
  const next = ids === undefined ? [] : list.filter((id) => !ids.includes(id));
  return next.length === list.length ? progress : { ...progress, unseenItems: next };
}

/** Item id per slot of a resolved outfit: what `Mascot wear` takes. */
export function outfitIds(outfit: ResolvedOutfit): Partial<Record<WearSlot, string>> {
  const out: Partial<Record<WearSlot, string>> = {};
  for (const slot of WEAR_SLOTS) {
    const def = outfit[slot];
    if (def) out[slot] = def.id;
  }
  return out;
}

/** Is there a new item for Mongle's closet ('wear') or for the room ('room')? */
export function hasUnseenIn(progress: Progress, catalog: readonly DecorDef[], group: 'wear' | 'room'): boolean {
  const ids = progress.unseenItems ?? [];
  return catalog.some((d) => ids.includes(d.id) && isWearSlot(d.kind) === (group === 'wear'));
}

export const hasUnseenItems = (progress: Progress): boolean => (progress.unseenItems?.length ?? 0) > 0;
