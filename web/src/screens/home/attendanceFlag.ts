/** Set when a finished round counted today's attendance; home reads it once to let the mascot hop (session memory only). */
const justCounted = new Set<string>();

export function markAttendanceJustCounted(profileId: string): void {
  justCounted.add(profileId);
}

/** True once after `markAttendanceJustCounted`, then false again. */
export function consumeAttendanceJustCounted(profileId: string): boolean {
  return justCounted.delete(profileId);
}
