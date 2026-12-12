/** Raw markup of the hand-drawn icon set (24px grid, stroke 2, currentColor). Bundled at build time. */
const RAW = import.meta.glob<string>('../assets/icons/*.svg', { query: '?raw', import: 'default', eager: true });

export const ICON_NAMES = [
  'arrow',
  'back',
  'backspace',
  'bulb',
  'check',
  'chunk',
  'chevron-down',
  'eraser',
  'family',
  'flame',
  'game-dictation',
  'game-pick',
  'game-spell',
  'hanger',
  'home',
  'install',
  'keyboard',
  'lock',
  'mic',
  'mic-rec',
  'my-voice',
  'play',
  'room',
  'plus',
  'retry',
  'share',
  'snowflake',
  'shift',
  'sound',
  'sparkle',
  'star',
  'sticker',
  'stop',
  'sweep',
  'trophy',
  'turtle',
  'undo',
] as const;

export type IconName = (typeof ICON_NAMES)[number];

/** Returns the SVG markup for an icon, or undefined if the asset is missing. */
export function iconMarkup(name: IconName): string | undefined {
  return RAW[`../assets/icons/${name}.svg`]?.trim();
}
