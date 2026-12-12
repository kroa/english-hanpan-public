import { useLayoutEffect, useRef, useState } from 'react';
import { isWearSlot, type DecorDef, type WearSlot } from '../data/decorSchema';
import { decorArtUrl } from './decorArtUrl';
import { wearArtOf } from './mascotWearArt';

/** Crop of the 200x200 wear drawing around its slot, so a tile shows the item big (docs/design/decorate.md 2절). */
const CROP: Readonly<Record<WearSlot, string>> = {
  head: '36 0 128 72',
  face: '40 68 120 50',
  neck: '44 120 112 70',
  hand: '128 40 72 150',
};

/** Space around the drawing in a fitted tile, as a share of its longer side. */
const FIT_PAD = 0.14;

/** A wear drawing centred in its own bounding box (the slot crop leaves an item off-centre, e.g. the ribbon on the right). */
function FittedWear({ inner, slot, className }: { inner: string; slot: WearSlot; className: string | undefined }) {
  const ref = useRef<SVGSVGElement>(null);
  const [viewBox, setViewBox] = useState(CROP[slot]);
  useLayoutEffect(() => {
    try {
      const box = ref.current?.getBBox();
      if (!box || box.width === 0 || box.height === 0) return;
      const side = Math.max(box.width, box.height) * (1 + FIT_PAD * 2);
      const x = box.x + box.width / 2 - side / 2;
      const y = box.y + box.height / 2 - side / 2;
      setViewBox(`${x.toFixed(1)} ${y.toFixed(1)} ${side.toFixed(1)} ${side.toFixed(1)}`);
    } catch {
      // no layout (tests, hidden): keep the slot crop
    }
  }, [inner]);
  return (
    <svg
      ref={ref}
      className={className}
      xmlns="http://www.w3.org/2000/svg"
      viewBox={viewBox}
      data-fitted="true"
      aria-hidden="true"
      focusable="false"
      dangerouslySetInnerHTML={{ __html: inner }}
    />
  );
}

/**
 * Decorative drawing of an item (the button or row around it carries the name). `fit`: centre a wear item in its own
 * bounding box instead of the fixed slot crop (new-item card thumbnails).
 */
export function DecorArt({ def, className, fit = false }: { def: DecorDef; className?: string; fit?: boolean }) {
  if (isWearSlot(def.kind)) {
    const inner = wearArtOf(def.id);
    if (inner === undefined) return null;
    if (fit) return <FittedWear inner={inner} slot={def.kind} className={className} />;
    return (
      <svg
        className={className}
        xmlns="http://www.w3.org/2000/svg"
        viewBox={CROP[def.kind]}
        aria-hidden="true"
        focusable="false"
        dangerouslySetInnerHTML={{ __html: inner }}
      />
    );
  }
  if (def.art.type === 'emoji') {
    return (
      <span className={className} role="img" aria-hidden="true">
        {def.art.emoji}
      </span>
    );
  }
  const url = decorArtUrl(def.id);
  return url === undefined ? null : <img className={className} src={url} alt="" aria-hidden="true" draggable={false} />;
}
