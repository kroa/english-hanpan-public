/**
 * Which conversation scenes are open (ADR 0010 1절: the policy lives here, never in the data). Pure.
 * The taster scene is free for everyone. Paid locks come with T70.
 * 정책 결정: a conversation does not count toward the daily play limit.
 */

export const FREE_TALK_IDS: readonly string[] = ['g3-hello'];

/** The scene the home "몽글이랑 이야기해요" card opens while there is only the taster. */
export const TASTER_TALK_ID = 'g3-hello';

export function isTalkOpen(sceneId: string): boolean {
  return FREE_TALK_IDS.includes(sceneId);
}
