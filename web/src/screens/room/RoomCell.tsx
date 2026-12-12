import { motion, useReducedMotion } from 'framer-motion';
import { DecorArt } from '../../components/DecorArt';
import type { DecorDef } from '../../data/decorSchema';
import type { GridCell } from '../../lib/roomGrid';
import { cellAriaLabel } from './roomCopy';

interface RoomCellProps {
  readonly cell: GridCell;
  readonly def: DecorDef | null;
  readonly isCandidate: boolean;
  readonly isSelected: boolean;
  readonly isEditMode: boolean;
  readonly onTap: (cell: GridCell, def: DecorDef | null, button: HTMLElement) => void;
}

export function RoomCell({ cell, def, isCandidate, isSelected, isEditMode, onTap }: RoomCellProps) {
  const reduceMotion = useReducedMotion() ?? false;

  return (
    <button
      type="button"
      className="room-cell"
      data-testid="room-cell"
      data-zone={cell.zone}
      data-col={cell.col}
      data-row={cell.row}
      data-item={def?.id ?? ''}
      data-empty={def === null}
      data-candidate={isCandidate}
      data-selected={isSelected}
      data-edit={isEditMode}
      aria-label={cellAriaLabel(cell, def?.name ?? null, isCandidate)}
      aria-pressed={def !== null && isEditMode ? isSelected : undefined}
      style={{
        gridColumn: cell.col + 1,
        gridRow: cell.row + 1,
        zIndex: isSelected ? 10 : cell.row + 1,
      }}
      onClick={(e) => {
        onTap(cell, def, e.currentTarget);
      }}
    >
      {def !== null ? (
        <>
          {isSelected ? <span className="room-cell-shadow" aria-hidden="true" /> : null}
          <motion.span
            key={def.id}
            {...(reduceMotion ? {} : { layoutId: def.id })}
            className="room-cell-art"
            initial={reduceMotion ? { opacity: 0 } : false}
            animate={{ opacity: 1 }}
            transition={
              reduceMotion
                ? { duration: 0.12 }
                : { layout: { duration: 0.28, ease: [0.34, 1.56, 0.64, 1] } }
            }
          >
            <DecorArt def={def} className="room-art" />
          </motion.span>
        </>
      ) : isCandidate ? (
        <span className="room-cell-plus" aria-hidden="true">
          +
        </span>
      ) : null}
    </button>
  );
}
