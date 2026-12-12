import { motion, useReducedMotion } from 'framer-motion';
import { useRef } from 'react';
import { Icon, type IconName } from '../../components/Icon';
import { PICKABLE_GAME_IDS, type GameId } from '../../lib/game/gameIds';
import type { GradeBand } from '../../lib/grade';
import './GameChips.css';

const ICON: Readonly<Record<GameId, IconName>> = { listen: 'game-pick', spelling: 'game-spell', dictation: 'game-dictation' };

/** Icon box colours in order (sky, blush, butter): the game's position decides, so a new game gets the next colour. */
const TONES = ['sky', 'blush', 'butter'] as const;

/** Chip names by grade group (spelling-dictation.md 1절): 1~2학년 shortest. */
const GAME_NAMES: Readonly<Record<GradeBand, Readonly<Record<GameId, string>>>> = {
  '1-2': { listen: '그림', spelling: '철자', dictation: '받아쓰기' },
  '3-4': { listen: '그림 고르기', spelling: '철자 퍼즐', dictation: '받아쓰기' },
  '5-6': { listen: '그림 고르기', spelling: '철자 퍼즐', dictation: '받아쓰기' },
};

interface GameChipsProps {
  band: GradeBand;
  value: GameId;
  onChange: (game: GameId) => void;
}

/**
 * The home game picker (ADR 0013 8절): one chip per game in PICKABLE_GAME_IDS, so a game that is not built (or is being
 * replaced, ADR 0017) never shows. Hidden
 * with fewer than two games. A radio group: arrow keys move the choice, the chosen chip carries a check as well as its colour.
 */
export function GameChips({ band, value, onChange }: GameChipsProps) {
  const reduceMotion = useReducedMotion() ?? false;
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  // The list grows as games are added; with fewer than two there is nothing to pick.
  const games = PICKABLE_GAME_IDS;
  if (games.length < 2) return null;
  const move = (from: number, step: number) => {
    const to = (from + step + games.length) % games.length;
    const id = games[to];
    if (id === undefined) return;
    onChange(id);
    refs.current[to]?.focus();
  };
  return (
    <div className="game-chips" role="radiogroup" aria-label="게임 고르기" data-testid="game-chips" data-count={games.length} data-band={band}>
      {games.map((id, i) => {
        const on = id === value;
        return (
          <motion.button
            key={id}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            className="game-chip"
            data-testid={`game-chip-${id}`}
            data-on={on}
            whileTap={{ scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 500, damping: 20 }}
            onClick={() => {
              onChange(id);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
                e.preventDefault();
                move(i, 1);
              } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
                e.preventDefault();
                move(i, -1);
              }
            }}
          >
            {/* the card face lifts (the button itself stays put, so layout and tests measure a still box) */}
            <motion.span
              className="game-chip-face"
              initial={false}
              animate={{ y: on ? -4 : 0 }}
              transition={reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 420, damping: 18 }}
            >
              <span className="game-chip-icon" data-tone={TONES[i % TONES.length]}>
                <Icon name={ICON[id]} size={band === '5-6' ? 28 : 40} />
              </span>
              <span className="game-chip-name">{GAME_NAMES[band][id]}</span>
              {on ? (
                <motion.span
                  className="game-chip-check"
                  aria-hidden="true"
                  initial={reduceMotion ? false : { scale: 0, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 500, damping: 16 }}
                >
                  <Icon name="check" size={16} />
                </motion.span>
              ) : null}
            </motion.span>
          </motion.button>
        );
      })}
    </div>
  );
}
