import { useCallback, useMemo, useRef, useState } from 'react';
import type { DecorDef } from '../../data/decorSchema';
import { DECOR_CATALOG } from '../../data/decorSource';
import { ownsDecor } from '../../lib/decor';
import { markItemsSeen } from '../../lib/decorEdit';
import type { Progress } from '../../lib/learning';
import {
  candidateCells,
  currentGrid,
  placeItem,
  removeItem,
  resetGrid,
  resolveGrid,
  setGridBackground,
  zoneOf,
  type GridCell,
  type RoomGrid,
} from '../../lib/roomGrid';
import { pushHistory, undo, type History } from '../../lib/roomHistory';
import { EDIT_COPY, pickPrompt } from './roomCopy';

export type RoomMode = 'view' | 'edit';

export interface SelectedItem {
  readonly source: 'sheet' | 'room';
  readonly def: DecorDef;
}

export type CompatTarget = { readonly kind: 'bg' } | { readonly kind: 'cell'; readonly cell: GridCell };

export const cellKey = (cell: GridCell): string => `${cell.zone}:${String(cell.col)}:${String(cell.row)}`;

interface UseRoomEditorParams {
  readonly progress: Progress;
  readonly isGrade12: boolean;
  readonly onSaveProgress: (next: Progress) => void;
  readonly onSound: () => void;
  readonly onCheer: (itemId: string) => void;
}

export function useRoomEditor({ progress, isGrade12, onSaveProgress, onSound, onCheer }: UseRoomEditorParams) {
  const [mode, setMode] = useState<RoomMode>('view');
  const [selected, setSelected] = useState<SelectedItem | null>(null);
  const [history, setHistory] = useState<History>([]);
  const [liveMessage, setLiveMessage] = useState('');
  const [coachVisible, setCoachVisible] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [compatTarget, setCompatTarget] = useState<CompatTarget | null>(null);
  const [fresh, setFresh] = useState<ReadonlySet<string>>(() => new Set());
  const openerRef = useRef<HTMLElement | null>(null);

  const grid = useMemo(() => currentGrid(progress), [progress]);
  const resolved = useMemo(() => resolveGrid(progress, DECOR_CATALOG), [progress]);

  const occupantByKey = useMemo(() => {
    const map = new Map<string, DecorDef>();
    for (const item of resolved.items) {
      map.set(cellKey(item.cell), item.def);
    }
    return map;
  }, [resolved.items]);

  const candidates = useMemo(() => {
    if (mode !== 'edit' || selected === null) return new Set<string>();
    return new Set(candidateCells(grid, selected.def).map(cellKey));
  }, [mode, selected, grid]);

  const commitGrid = useCallback(
    (nextGrid: RoomGrid, recordHistory = true) => {
      if (recordHistory) {
        setHistory((h) => pushHistory(h, grid));
      }
      onSaveProgress({ ...progress, roomGrid: nextGrid });
    },
    [grid, onSaveProgress, progress],
  );

  const markRoomUnseen = useCallback(
    (filter?: (d: DecorDef) => boolean) => {
      const ids = DECOR_CATALOG.filter(
        (d) => (d.kind === 'bg' || zoneOf(d.kind) !== null) && (!filter || filter(d)) && progress.unseenItems?.includes(d.id) === true,
      ).map((d) => d.id);
      if (ids.length === 0) return;
      setFresh(new Set(ids));
      onSaveProgress(markItemsSeen(progress, ids));
    },
    [onSaveProgress, progress],
  );

  const enterEdit = useCallback(() => {
    onSound();
    setCompatTarget(null);
    setSelected(null);
    setMode('edit');
    setCoachVisible(isGrade12);
    markRoomUnseen();
  }, [isGrade12, markRoomUnseen, onSound]);

  const exitEdit = useCallback(() => {
    onSound();
    setSelected(null);
    setCoachVisible(false);
    setResetOpen(false);
    setMode('view');
  }, [onSound]);

  const selectFromSheet = useCallback(
    (def: DecorDef) => {
      onSound();
      setCoachVisible(false);
      if (!ownsDecor(progress, def)) return;

      if (def.kind === 'bg') {
        const next = setGridBackground(grid, def);
        if (next !== grid) {
          commitGrid(next, true);
          onCheer(def.id);
        }
        setSelected(null);
        setLiveMessage(EDIT_COPY.bgChanged);
        return;
      }

      if (selected?.def.id === def.id) {
        setSelected(null);
        setLiveMessage('');
        return;
      }

      const alreadyPlaced = Object.hasOwn(grid.cells, def.id);
      if (!alreadyPlaced && candidateCells(grid, def).length === 0) {
        setSelected(null);
        setLiveMessage(EDIT_COPY.roomFull);
        return;
      }

      setSelected({ source: alreadyPlaced ? 'room' : 'sheet', def });
      setLiveMessage(pickPrompt(def.name));
    },
    [commitGrid, grid, onCheer, onSound, progress, selected],
  );

  const closeCompat = useCallback(() => {
    setCompatTarget(null);
    window.setTimeout(() => {
      openerRef.current?.focus({ preventScroll: true });
    }, 0);
  }, []);

  const tapCell = useCallback(
    (cell: GridCell, occupant: DecorDef | null, button: HTMLElement) => {
      onSound();
      if (mode === 'view') {
        openerRef.current = button;
        setCompatTarget({ kind: 'cell', cell });
        markRoomUnseen((d) => zoneOf(d.kind) === cell.zone);
        return;
      }

      setCoachVisible(false);
      if (selected === null) {
        if (occupant !== null) {
          setSelected({ source: 'room', def: occupant });
          setLiveMessage(pickPrompt(occupant.name));
        } else {
          setLiveMessage(EDIT_COPY.pickFirst);
        }
        return;
      }

      if (occupant !== null && occupant.id === selected.def.id) {
        setSelected(null);
        setLiveMessage('');
        return;
      }

      if (occupant !== null) {
        setLiveMessage(EDIT_COPY.occupied);
        return;
      }

      const result = placeItem(grid, selected.def, cell);
      if (!result.ok) {
        if (result.reason === 'full') setLiveMessage(EDIT_COPY.roomFull);
        else if (result.reason === 'wrong-zone') setLiveMessage(EDIT_COPY.wrongZone);
        else if (result.reason === 'occupied') setLiveMessage(EDIT_COPY.occupied);
        return;
      }

      commitGrid(result.grid, true);
      onCheer(selected.def.id);
      setLiveMessage(selected.source === 'room' ? EDIT_COPY.moved : EDIT_COPY.placed);
      setSelected(null);
    },
    [commitGrid, grid, markRoomUnseen, mode, onCheer, onSound, selected],
  );

  const removeSelected = useCallback(() => {
    if (selected === null || !Object.hasOwn(grid.cells, selected.def.id)) return;
    onSound();
    commitGrid(removeItem(grid, selected.def.id), true);
    setSelected(null);
    setLiveMessage(EDIT_COPY.removed);
  }, [commitGrid, grid, onSound, selected]);

  const handleUndo = useCallback(() => {
    const res = undo(history);
    if (!res) return;
    onSound();
    setHistory(res.history);
    onSaveProgress({ ...progress, roomGrid: res.grid });
    setSelected(null);
    setLiveMessage(EDIT_COPY.undone);
  }, [history, onSaveProgress, onSound, progress]);

  const openReset = useCallback((button: HTMLElement) => {
    onSound();
    openerRef.current = button;
    setResetOpen(true);
  }, [onSound]);

  const closeReset = useCallback(() => {
    setResetOpen(false);
    window.setTimeout(() => {
      openerRef.current?.focus({ preventScroll: true });
    }, 0);
  }, []);

  const confirmReset = useCallback(() => {
    onSound();
    const next = resetGrid(grid, DECOR_CATALOG);
    commitGrid(next, true);
    setSelected(null);
    setResetOpen(false);
    setLiveMessage(EDIT_COPY.resetDone);
  }, [commitGrid, grid, onSound]);

  const openBgCompat = useCallback(
    (button: HTMLElement) => {
      onSound();
      openerRef.current = button;
      setCompatTarget({ kind: 'bg' });
      markRoomUnseen((d) => d.kind === 'bg');
    },
    [markRoomUnseen, onSound],
  );

  const chooseCompat = useCallback(
    (def: DecorDef) => {
      if (compatTarget === null || !ownsDecor(progress, def)) return;
      onSound();
      if (compatTarget.kind === 'bg') {
        const next = setGridBackground(grid, def);
        if (next !== grid) {
          commitGrid(next, false);
          onCheer(def.id);
        }
        closeCompat();
        return;
      }
      const res = placeItem(grid, def, compatTarget.cell);
      if (!res.ok) {
        if (res.reason === 'full') setLiveMessage(EDIT_COPY.roomFull);
        return;
      }
      commitGrid(res.grid, false);
      onCheer(def.id);
      closeCompat();
    },
    [closeCompat, commitGrid, compatTarget, grid, onCheer, onSound, progress],
  );

  const removeCompat = useCallback(() => {
    if (compatTarget === null || compatTarget.kind !== 'cell') return;
    const occupant = occupantByKey.get(cellKey(compatTarget.cell));
    if (!occupant) return;
    onSound();
    commitGrid(removeItem(grid, occupant.id), false);
    closeCompat();
  }, [closeCompat, commitGrid, compatTarget, grid, occupantByKey, onSound]);

  const cancelSelection = useCallback(() => {
    setSelected(null);
    setLiveMessage('');
  }, []);

  const dismissCoach = useCallback(() => {
    setCoachVisible(false);
  }, []);

  return {
    mode,
    grid,
    resolved,
    occupantByKey,
    selected,
    candidates,
    canUndo: history.length > 0,
    liveMessage,
    coachVisible,
    resetOpen,
    compatTarget,
    fresh,
    enterEdit,
    exitEdit,
    selectFromSheet,
    tapCell,
    removeSelected,
    handleUndo,
    openReset,
    closeReset,
    confirmReset,
    openBgCompat,
    closeCompat,
    chooseCompat,
    removeCompat,
    cancelSelection,
    dismissCoach,
  };
}
