import type { ReactNode } from 'react';
import { LayoutGroup, motion, useReducedMotion } from 'framer-motion';
import { decorArtUrl } from '../../components/decorArtUrl';
import { Mascot } from '../../components/Mascot';
import type { DecorDef, WearSlot } from '../../data/decorSchema';
import { GRID, type GridCell } from '../../lib/roomGrid';
import { RoomCell } from './RoomCell';
import { FLOOR_AREA, MONGLE_CELL, WALL_AREA, type ZoneArea } from './roomLayout';
import { cellKey } from './useRoomEditor';

interface RoomStageProps {
  readonly bg: DecorDef | null;
  readonly lastBg: DecorDef | null;
  readonly wear: Readonly<Partial<Record<WearSlot, string>>>;
  readonly happy: boolean;
  readonly occupantByKey: ReadonlyMap<string, DecorDef>;
  readonly candidates: ReadonlySet<string>;
  readonly selectedId: string | null;
  readonly isEditMode: boolean;
  readonly companion?: ReactNode;
  readonly onTapCell: (cell: GridCell, def: DecorDef | null, button: HTMLElement) => void;
}

const FADE_S = 0.32;

const areaStyle = (area: ZoneArea) => ({
  left: `${String(area.left)}%`,
  top: `${String(area.top)}%`,
  width: `${String(area.width)}%`,
  height: `${String(area.height)}%`,
});

const buildCells = (zone: 'wall' | 'floor'): GridCell[] => {
  const { cols, rows } = GRID[zone];
  const list: GridCell[] = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      list.push({ zone, col, row });
    }
  }
  return list;
};

const WALL_CELLS = buildCells('wall');
const FLOOR_CELLS = buildCells('floor');

export function RoomStage({
  bg,
  lastBg,
  wear,
  happy,
  occupantByKey,
  candidates,
  selectedId,
  isEditMode,
  companion,
  onTapCell,
}: RoomStageProps) {
  const reduceMotion = useReducedMotion() ?? false;
  const bgUrl = bg ? decorArtUrl(bg.id) : undefined;
  const lastBgUrl = lastBg ? decorArtUrl(lastBg.id) : undefined;

  return (
    <div className="room-stage-scroll">
      <div className="room-box" data-testid="room-box" data-bg={bg?.id ?? ''}>
        {lastBgUrl ? <img className="room-bg" src={lastBgUrl} alt="" aria-hidden="true" draggable={false} /> : null}
        {bgUrl ? (
          <motion.img
            key={bg?.id}
            className="room-bg"
            data-testid="room-bg"
            src={bgUrl}
            alt=""
            aria-hidden="true"
            draggable={false}
            {...(reduceMotion || lastBg === null
              ? {}
              : { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { duration: FADE_S } })}
          />
        ) : null}

        <LayoutGroup>
          <div className="room-grid room-grid-wall" style={areaStyle(WALL_AREA)}>
            {WALL_CELLS.map((cell) => {
              const key = cellKey(cell);
              const def = occupantByKey.get(key) ?? null;
              return (
                <RoomCell
                  key={key}
                  cell={cell}
                  def={def}
                  isCandidate={candidates.has(key)}
                  isSelected={def !== null && selectedId === def.id}
                  isEditMode={isEditMode}
                  onTap={onTapCell}
                />
              );
            })}
          </div>

          <div className="room-grid room-grid-floor" style={areaStyle(FLOOR_AREA)}>
            {FLOOR_CELLS.map((cell) => {
              if (cell.col === MONGLE_CELL.col && cell.row === MONGLE_CELL.row) {
                return (
                  <div
                    key={cellKey(cell)}
                    className="room-mongle-cell"
                    data-testid="room-mongle"
                    aria-hidden="true"
                    style={{ gridColumn: cell.col + 1, gridRow: cell.row + 1, zIndex: cell.row + 1 }}
                  >
                    <Mascot expression={happy ? 'happy' : 'default'} size="100%" wear={wear} />
                  </div>
                );
              }
              const key = cellKey(cell);
              const def = occupantByKey.get(key) ?? null;
              return (
                <RoomCell
                  key={key}
                  cell={cell}
                  def={def}
                  isCandidate={candidates.has(key)}
                  isSelected={def !== null && selectedId === def.id}
                  isEditMode={isEditMode}
                  onTap={onTapCell}
                />
              );
            })}
          </div>
        </LayoutGroup>
        {companion}
      </div>
    </div>
  );
}
