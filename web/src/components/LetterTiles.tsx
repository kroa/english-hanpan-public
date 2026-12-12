import { motion, useReducedMotion } from 'framer-motion';
import type { Tile } from '../lib/game/spelling';
import './LetterTiles.css';

interface LetterTilesProps {
  tiles: readonly Tile[];
  /** Tiles already placed in a slot: they leave a gap. */
  usedIds: ReadonlySet<string>;
  /** The tile that glows (a hint, or the 3rd wrong tap). */
  glowId: string | null;
  /** Bump the key to shake this tile (a wrong letter). */
  wrong: { readonly tileId: string; readonly key: number } | null;
  disabled: boolean;
  onTile: (tileId: string) => void;
}

type Bezier = [number, number, number, number];
const SPRING: Bezier = [0.34, 1.56, 0.64, 1];

/**
 * The letter tiles (spelling-game.md 4절). Props only. A wrong tile sways and turns lavender, then goes back; a hint glows
 * mint. Keys are 56px+ wide and 64px+ high (touch). Reduced motion: no sway, a colour change only.
 */
export function LetterTiles({ tiles, usedIds, glowId, wrong, disabled, onTile }: LetterTilesProps) {
  const reduceMotion = useReducedMotion() ?? false;
  return (
    <div className="letter-tiles" role="group" aria-label="글자 타일" data-testid="letter-tiles">
      {tiles.map((tile, i) => {
        const used = usedIds.has(tile.id);
        const isWrong = wrong !== null && wrong.tileId === tile.id;
        const state = used ? 'used' : isWrong ? 'wrong' : glowId === tile.id ? 'glow' : 'idle';
        return (
          <motion.button
            key={`${tile.id}-${isWrong ? String(wrong.key) : ''}`}
            type="button"
            className="letter-tile"
            data-testid="letter-tile"
            data-letter={tile.letter}
            data-id={tile.id}
            data-state={state}
            disabled={disabled || used}
            aria-hidden={used ? true : undefined}
            tabIndex={used ? -1 : 0}
            initial={reduceMotion ? false : { opacity: 0, y: 24 }}
            animate={
              isWrong && !reduceMotion
                ? { opacity: 1, y: 0, x: [0, -7, 7, -7, 7, 0] }
                : glowId === tile.id && !reduceMotion && !used
                  ? { opacity: 1, y: 0, x: 0, scale: [1, 1.06, 1, 1.06, 1] }
                  : { opacity: used ? 0 : 1, y: 0, x: 0, scale: 1 }
            }
            transition={
              isWrong && !reduceMotion
                ? { duration: 0.5, ease: [0.65, 0, 0.35, 1] }
                : glowId === tile.id && !reduceMotion
                  ? { duration: 1.6, ease: [0.65, 0, 0.35, 1] }
                  : { duration: 0.28, delay: reduceMotion ? 0 : i * 0.04, ease: SPRING }
            }
            whileTap={{ scale: disabled || used ? 1 : 0.94 }}
            onClick={() => {
              onTile(tile.id);
            }}
          >
            {tile.letter}
          </motion.button>
        );
      })}
    </div>
  );
}
