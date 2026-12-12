/** The current billing implementation (ADR 0015 6절): everything is the free trial and codes cannot be redeemed yet. Replace when T21 connects. */
import type { BillingService } from './types';

export type { BillingService, EntitlementStatus, RedeemResult } from './types';

export const localBilling: BillingService = {
  getStatus: () => ({ kind: 'trial' }),
  redeemCode: () => Promise.resolve({ ok: false, reason: 'unavailable' }),
};

/** Screens call this and nothing else from billing. */
export function useBilling(): BillingService {
  return localBilling;
}
