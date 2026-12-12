/**
 * Which pointer may draw (ADR 0018 2절). One stroke = one pointer. Once a pen has been seen, touches are ignored (the palm
 * resting on the screen); a pen coming down during a touch stroke replaces it. A mouse is always fine. Pure.
 */
export type InkPointerType = 'pen' | 'touch' | 'mouse';

export type PointerDecision = 'start' | 'replace' | 'ignore';

/**
 * @param type `PointerEvent.pointerType` of a pointerdown
 * @param penSeen a pen was used on this canvas during this round
 * @param active the type of the stroke being drawn now, or null
 */
export function acceptPointer(type: string, penSeen: boolean, active: InkPointerType | null): PointerDecision {
  if (type !== 'pen' && type !== 'touch' && type !== 'mouse') return 'ignore';
  if (active === null) return type === 'touch' && penSeen ? 'ignore' : 'start';
  // A stroke is going on: a second finger (zoom try) is ignored; a pen takes over from a touch (the palm landed first).
  return active === 'touch' && type === 'pen' ? 'replace' : 'ignore';
}
