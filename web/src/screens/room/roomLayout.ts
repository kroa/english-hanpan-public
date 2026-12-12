/**
 * Percent layout of the wall and floor grid zones inside the 4:3 room box
 * (docs/design/decorate-v2-room-grid.md 1-1절). Mongle occupies floor (col 2, row 1).
 */
export interface ZoneArea {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** The room box is 4:3: height = width * 0.75. */
export const ROOM_ASPECT = 4 / 3;

export const WALL_AREA: ZoneArea = { left: 3, top: 6, width: 94, height: 26 };

export const FLOOR_AREA: ZoneArea = { left: 3, top: 42, width: 94, height: 54 };

export const MONGLE_CELL = { zone: 'floor', col: 2, row: 1 } as const;
