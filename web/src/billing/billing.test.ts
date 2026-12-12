import { describe, expect, it } from 'vitest';
import { localBilling, useBilling } from './index';

describe('localBilling (acceptance 25)', () => {
  it('is the free trial', () => {
    expect(useBilling().getStatus()).toEqual({ kind: 'trial' });
  });
  it('never redeems a code: always unavailable, whatever the input', async () => {
    for (const code of ['', 'ABCD-1234', 'x'.repeat(500)]) {
      expect(await localBilling.redeemCode(code)).toEqual({ ok: false, reason: 'unavailable' });
    }
  });
});
