import { useState } from 'react';
import { DecorArt } from '../../components/DecorArt';
import { Icon } from '../../components/Icon';
import type { DecorDef } from '../../data/decorSchema';
import type { GradeBand } from '../../lib/grade';
import { zoneOf } from '../../lib/roomGrid';
import { EDIT_COPY, EDIT_HINT, SHEET_TABS, type SheetCategory } from './roomCopy';

interface RoomItemSheetProps {
  readonly band: GradeBand;
  readonly ownedItems: readonly DecorDef[];
  readonly placedIds: ReadonlySet<string>;
  readonly activeBgId: string | null;
  readonly selectedId: string | null;
  readonly fresh: ReadonlySet<string>;
  readonly coachVisible: boolean;
  readonly onSelect: (def: DecorDef) => void;
  readonly onDismissCoach: () => void;
}

const matchesCategory = (def: DecorDef, cat: SheetCategory): boolean => {
  if (cat === 'all') return def.kind === 'bg' || zoneOf(def.kind) !== null;
  if (cat === 'bg') return def.kind === 'bg';
  return zoneOf(def.kind) === cat;
};

/** 1~2학년용 손가락 탭 안내 SVG (외부 이미지 금지 규칙 준수). */
function FingerSvg() {
  return (
    <svg className="room-coach-finger" viewBox="0 0 32 32" width="28" height="28" aria-hidden="true">
      <path
        d="M14 4a3 3 0 0 1 3 3v8h1.5a2.5 2.5 0 0 1 2.5 2.5v.5h1a2.5 2.5 0 0 1 2.5 2.5V24a6 6 0 0 1-6 6h-5a6 6 0 0 1-5.4-3.4l-2.8-5.8a2.3 2.3 0 0 1 3.7-2.6L11 20V7a3 3 0 0 1 3-3Z"
        fill="currentColor"
      />
    </svg>
  );
}

export function RoomItemSheet({
  band,
  ownedItems,
  placedIds,
  activeBgId,
  selectedId,
  fresh,
  coachVisible,
  onSelect,
  onDismissCoach,
}: RoomItemSheetProps) {
  const [category, setCategory] = useState<SheetCategory>('all');
  const visibleItems = ownedItems.filter((d) => matchesCategory(d, category));
  const hint = EDIT_HINT[band];

  return (
    <section className="room-dock" data-testid="room-dock" aria-label="가진 방 아이템">
      {coachVisible && band === '1-2' ? (
        <button
          type="button"
          className="room-coach"
          data-testid="room-finger-coach"
          aria-label={EDIT_COPY.coachAria}
          onClick={onDismissCoach}
        >
          <FingerSvg />
          <span className="room-coach-arrow" aria-hidden="true">
            →
          </span>
          <span className="room-coach-plus" aria-hidden="true">
            +
          </span>
        </button>
      ) : hint !== null ? (
        <p className="room-edit-hint" data-testid="room-edit-hint">
          {hint}
        </p>
      ) : null}

      <div className="room-tabs" role="tablist" aria-label="아이템 종류">
        {SHEET_TABS.map((tab) => {
          const active = category === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              className="room-tab"
              data-testid={`room-tab-${tab.id}`}
              onClick={() => {
                setCategory(tab.id);
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <ul className="room-choices" data-testid="room-dock-items">
        {visibleItems.length === 0 ? <li className="room-none">아직 없어요</li> : null}
        {visibleItems.map((def) => {
          const isBgActive = def.kind === 'bg' && activeBgId === def.id;
          const isPlaced = def.kind === 'bg' ? isBgActive : placedIds.has(def.id);
          const isSelected = selectedId === def.id;
          return (
            <li key={def.id} className="room-choice-wrap">
              <button
                type="button"
                className="room-choice room-dock-tile"
                data-testid="room-dock-item"
                data-id={def.id}
                data-placed={isPlaced}
                data-new={fresh.has(def.id)}
                aria-pressed={isSelected || isBgActive}
                aria-label={`${def.name}${isPlaced ? ', 놓여 있음' : ''}${fresh.has(def.id) ? ', 새로 받음' : ''}`}
                onClick={() => {
                  onSelect(def);
                }}
              >
                <DecorArt def={def} className="room-choice-art" />
                {band !== '1-2' ? (
                  <span className="room-choice-name" aria-hidden="true">
                    {def.name}
                  </span>
                ) : null}
                {fresh.has(def.id) ? <span className="room-dot" aria-hidden="true" /> : null}
                {isPlaced ? (
                  <span className="room-placed-mark" aria-hidden="true">
                    ✓
                  </span>
                ) : null}
                {def.source.by === 'season' ? (
                  <span className="room-choice-season" data-testid="season-badge" aria-hidden="true">
                    <Icon name="snowflake" size={16} />
                  </span>
                ) : null}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
