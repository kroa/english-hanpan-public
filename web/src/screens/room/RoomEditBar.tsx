import { Icon } from '../../components/Icon';
import { EDIT_COPY } from './roomCopy';
import type { RoomMode } from './useRoomEditor';

interface RoomEditBarProps {
  readonly mode: RoomMode;
  readonly canUndo: boolean;
  readonly canRemove: boolean;
  readonly bgLabel: string;
  readonly closetLabel: string;
  readonly onEnterEdit: () => void;
  readonly onExitEdit: () => void;
  readonly onUndo: () => void;
  readonly onOpenReset: (button: HTMLElement) => void;
  readonly onRemoveSelected: () => void;
  readonly onOpenBg: (button: HTMLElement) => void;
  readonly onOpenCloset: () => void;
}

export function RoomEditBar({
  mode,
  canUndo,
  canRemove,
  bgLabel,
  closetLabel,
  onEnterEdit,
  onExitEdit,
  onUndo,
  onOpenReset,
  onRemoveSelected,
  onOpenBg,
  onOpenCloset,
}: RoomEditBarProps) {
  if (mode === 'view') {
    return (
      <div className="room-edit-bar" data-testid="room-edit-bar" data-mode="view">
        <button type="button" className="room-btn room-btn-primary" data-testid="room-edit-start" onClick={onEnterEdit}>
          {EDIT_COPY.editStart}
        </button>
        <button
          type="button"
          className="room-btn"
          data-testid="room-bg-button"
          onClick={(e) => {
            onOpenBg(e.currentTarget);
          }}
        >
          {bgLabel}
        </button>
        <button type="button" className="room-btn" data-testid="room-to-closet" onClick={onOpenCloset}>
          <Icon name="hanger" size={24} />
          {closetLabel}
        </button>
      </div>
    );
  }

  return (
    <div className="room-edit-bar" data-testid="room-edit-bar" data-mode="edit" data-count={canRemove ? '4' : '3'}>
      <button type="button" className="room-btn" data-testid="room-undo" disabled={!canUndo} onClick={onUndo}>
        {EDIT_COPY.undo}
      </button>
      <button
        type="button"
        className="room-btn"
        data-testid="room-reset"
        onClick={(e) => {
          onOpenReset(e.currentTarget);
        }}
      >
        {EDIT_COPY.reset}
      </button>
      {canRemove ? (
        <button type="button" className="room-btn room-btn-remove" data-testid="room-edit-remove" onClick={onRemoveSelected}>
          {EDIT_COPY.remove}
        </button>
      ) : null}
      <button type="button" className="room-btn room-btn-primary" data-testid="room-edit-done" onClick={onExitEdit}>
        {EDIT_COPY.editDone}
      </button>
    </div>
  );
}
