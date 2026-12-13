import { CompanionGift } from '../../companion/CompanionGifts';
import { CompanionItem } from '../../companion/CompanionItems';
import { loadCompanionItems } from '../../data/companion/companionSource';
import { PAL_SLOTS, palOutfitKey, type CompanionItemDef, type PalSlot } from '../../data/companion/companionSchema';
import type { AgeBand } from '../../lib/ageBand';
import { companionVisible } from '../../lib/companion/access';
import { ownedCompanionItems } from '../../lib/companion/gifts';
import type { Progress } from '../../lib/learning';
import './CompanionPanel.css';

const SLOT_LABEL: Readonly<Record<PalSlot, string>> = { head: '머리', neck: '목', hand: '손' };

function Art({ def }: { def: CompanionItemDef }) {
  if (def.id === 'pal-cushion') return <CompanionGift kind="sitCushion" size={40} />;
  if (def.id === 'pal-frame') return <CompanionGift kind="familyFrame" size={40} />;
  if (def.id === 'pal-hat') return <CompanionItem kind="hat" size={40} />;
  if (def.id === 'pal-scarf') return <CompanionItem kind="scarf" size={40} />;
  return <span aria-hidden="true">{def.emoji}</span>;
}

/** Gifts the dog brought and the three dress-up slots (head, neck, hand). Renders nothing for elementary bands. */
export function CompanionPanel({
  band,
  progress,
  onChange,
}: {
  readonly band: AgeBand;
  readonly progress: Progress;
  readonly onChange: (next: Progress) => void;
}) {
  if (!companionVisible(band)) return null;
  const owned = ownedCompanionItems(progress, band, loadCompanionItems(band));
  if (owned.length === 0) return null;
  const gifts = owned.filter((d) => d.kind !== 'wear');
  const wears = owned.filter((d) => d.kind === 'wear');
  const wear = (def: CompanionItemDef) => {
    if (def.slot === undefined) return;
    const key = palOutfitKey(def.slot);
    const { [key]: current, ...rest } = progress.outfit ?? {};
    onChange({ ...progress, outfit: current === def.id ? rest : { ...rest, [key]: def.id } });
  };
  return (
    <section className="pal-panel" data-testid="companion-panel" aria-label="단짝 강아지 선물과 꾸미기">
      {gifts.length > 0 ? (
        <ul className="pal-gifts" aria-label="단짝 선물" data-testid="companion-gifts">
          {gifts.map((d) => (
            <li key={d.id} className="pal-gift" data-gift-id={d.id}>
              <Art def={d} />
              <span>{d.name}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {wears.length > 0 ? (
        <div className="pal-slots" role="group" aria-label="단짝 꾸미기" data-testid="companion-slots">
          {PAL_SLOTS.map((slot) =>
            wears
              .filter((d) => d.slot === slot)
              .map((d) => {
                const on = progress.outfit?.[palOutfitKey(slot)] === d.id;
                return (
                  <button
                    key={d.id}
                    type="button"
                    className="pal-slot"
                    aria-pressed={on}
                    data-testid={`companion-slot-${slot}`}
                    onClick={() => {
                      wear(d);
                    }}
                  >
                    <Art def={d} />
                    <span>{SLOT_LABEL[slot]}</span>
                  </button>
                );
              }),
          )}
        </div>
      ) : null}
    </section>
  );
}
