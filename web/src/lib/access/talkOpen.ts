/** Whether a conversation scene can be started right now. Pure. The free-scene table lives in ./talk.ts. */
import { COURSE_SCENE_ID_PATTERN } from '../../data/talkSchema';
import { ACCESS_LIMITS_ENABLED } from './config';
import { isTalkOpen } from './talk';

/** With the free-plan limits off (test period, 정책 결정) every scene is open, like every pack. */
export function isTalkAvailable(sceneId: string, limitsEnabled = ACCESS_LIMITS_ENABLED): boolean {
  // Course scenes are outside the daily/free-scene limit (ADR 0022).
  if (COURSE_SCENE_ID_PATTERN.test(sceneId)) return true;
  return !limitsEnabled || isTalkOpen(sceneId);
}
