/** Entitlement state shown in the parent corner (ADR 0015 6절). Screens never know prices or code rules. */
export type EntitlementStatus =
  | { readonly kind: 'trial' }
  | { readonly kind: 'active'; readonly expiresOn: string }
  | { readonly kind: 'expired' };

/** Why a code did not work. 'unavailable' = the server check is not connected yet (T21). */
export type RedeemResult =
  | { readonly ok: true; readonly status: EntitlementStatus }
  | { readonly ok: false; readonly reason: 'unavailable' | 'invalid' };

export interface BillingService {
  getStatus(): EntitlementStatus;
  redeemCode(code: string): Promise<RedeemResult>;
}
