/** Whether a conversation scene can be started right now. Pure. The free-scene table lives in ./talk.ts. */
import { ACCESS_LIMITS_ENABLED } from './config';
import { isTalkOpen } from './talk';

/** With the free-plan limits off (test period, 정책 결정) every scene is open, like every pack. */
export function isTalkAvailable(sceneId: string, limitsEnabled = ACCESS_LIMITS_ENABLED): boolean {
  return !limitsEnabled || isTalkOpen(sceneId);
}
