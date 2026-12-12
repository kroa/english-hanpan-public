import { describe, expect, it } from 'vitest';
import { acceptPointer } from './pointer';

describe('acceptPointer (palm and second finger, ADR 0018 2절)', () => {
  it('with no stroke going on: pen and mouse start; touch starts until a pen has been seen', () => {
    expect(acceptPointer('pen', false, null)).toBe('start');
    expect(acceptPointer('mouse', true, null)).toBe('start');
    expect(acceptPointer('touch', false, null)).toBe('start');
    expect(acceptPointer('touch', true, null)).toBe('ignore');
  });

  it('during a stroke: a pen replaces a touch stroke (palm first); everything else is ignored', () => {
    expect(acceptPointer('pen', false, 'touch')).toBe('replace');
    expect(acceptPointer('touch', false, 'touch')).toBe('ignore');
    expect(acceptPointer('pen', true, 'pen')).toBe('ignore');
    expect(acceptPointer('touch', true, 'pen')).toBe('ignore');
    expect(acceptPointer('mouse', false, 'touch')).toBe('ignore');
  });

  it('an unknown pointer type is ignored', () => {
    expect(acceptPointer('', false, null)).toBe('ignore');
    expect(acceptPointer('eraser', false, null)).toBe('ignore');
  });
});
