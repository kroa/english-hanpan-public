import { describe, expect, it } from 'vitest';
import { FLOW_STAGES, advanceFlow, startFlow, type Flow, type FlowEvent, type FlowKind } from './parentFlow';

const run = (flow: Flow | null, events: FlowEvent[]) => {
  let state = flow;
  const effects: string[] = [];
  for (const e of events) {
    const out = advanceFlow(state, e);
    state = out.flow;
    if (out.effect) effects.push(out.effect);
  }
  return { state, effects };
};

describe('record erase (acceptance 12): password, then two questions, then it runs', () => {
  const clear = () => startFlow('clear');
  it('runs only after pin-ok, yes, yes', () => {
    expect(run(clear(), ['pin-ok', 'yes', 'yes'])).toEqual({ state: null, effects: ['clear'] });
  });
  it('stops with nothing erased after every shorter path', () => {
    expect(run(clear(), [])).toEqual({ state: clear(), effects: [] });
    expect(run(clear(), ['pin-ok']).effects).toEqual([]);
    expect(run(clear(), ['pin-ok', 'yes']).effects).toEqual([]);
    expect(run(clear(), ['pin-ok', 'yes']).state?.stage).toBe('ask2');
  });
  it('cancel at any step ends it without an effect', () => {
    for (const before of [[], ['pin-ok'], ['pin-ok', 'yes']] as FlowEvent[][]) {
      expect(run(clear(), [...before, 'cancel'])).toEqual({ state: null, effects: [] });
    }
  });
  it('no step can be skipped: "yes" before the password and a second pin-ok do nothing', () => {
    expect(run(clear(), ['yes', 'yes', 'yes'])).toEqual({ state: clear(), effects: [] });
    expect(run(clear(), ['pin-ok', 'pin-ok', 'pin-ok']).state?.stage).toBe('ask');
    expect(run(clear(), ['pin-ok', 'setup-done']).state?.stage).toBe('ask');
  });
  it('after it ran, further events do nothing (no second erase)', () => {
    expect(run(clear(), ['pin-ok', 'yes', 'yes', 'yes', 'yes'])).toEqual({ state: null, effects: ['clear'] });
  });
});

describe('the other important actions', () => {
  it('grade: password, one question, then the effect; the picked grade is kept on the way', () => {
    const start = startFlow('grade', 5);
    expect(start).toEqual({ kind: 'grade', stage: 'pin', grade: 5 });
    expect(run(start, ['pin-ok']).state).toEqual({ kind: 'grade', stage: 'ask', grade: 5 });
    expect(run(start, ['pin-ok', 'yes'])).toEqual({ state: null, effects: ['grade'] });
    expect(run(start, ['pin-ok', 'cancel']).effects).toEqual([]);
    expect(run(start, ['yes']).effects).toEqual([]);
  });
  it('password: the new password must be made after the old one was confirmed', () => {
    expect(run(startFlow('password'), ['setup-done']).effects).toEqual([]);
    expect(run(startFlow('password'), ['pin-ok', 'setup-done'])).toEqual({ state: null, effects: ['password'] });
  });
  it('every action starts with the password', () => {
    for (const kind of Object.keys(FLOW_STAGES) as FlowKind[]) expect(FLOW_STAGES[kind][0]).toBe('pin');
  });
  it('no flow, no effect', () => {
    expect(advanceFlow(null, 'pin-ok')).toEqual({ flow: null, effect: null });
  });
});
