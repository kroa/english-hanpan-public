/** URL of a room item's drawing (props and backgrounds, assets/decor/<id>.svg). A Map, so odd ids never hit inherited keys. */
const files = import.meta.glob<string>('../assets/decor/*.svg', { query: '?url', import: 'default', eager: true });
const ROOM_ART: ReadonlyMap<string, string> = new Map(Object.entries(files));

export const decorArtUrl = (id: string): string | undefined => ROOM_ART.get(`../assets/decor/${id}.svg`);
