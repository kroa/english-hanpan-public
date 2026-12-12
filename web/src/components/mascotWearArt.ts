/** Worn-item drawings (our own SVG files, assets/mascot/wear/<id>.svg), by item id. Inner drawing only. */
import { wearInner } from '../lib/mascotWear';

const files = import.meta.glob<string>('../assets/mascot/wear/*.svg', { query: '?raw', import: 'default', eager: true });

/** A Map, so ids like "__proto__" or "constructor" (from a damaged record) never hit an inherited property. */
const WEAR_ART: ReadonlyMap<string, string> = new Map(
  Object.entries(files).map(([path, svg]) => [path.replace(/^.*\/([^/]+)\.svg$/, '$1'), wearInner(svg)]),
);

export const wearArtOf = (id: string): string | undefined => WEAR_ART.get(id);
export const wearArtIds = (): readonly string[] => [...WEAR_ART.keys()];
