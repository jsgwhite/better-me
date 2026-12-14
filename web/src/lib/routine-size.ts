/**
 * Routine size: a note, never a cap.
 *
 * A routine with many habits in it may be a lot for one part of a day, so past
 * ROUTINE_NOTE_ABOVE the UI shows a gentle note saying so. Nothing is trimmed
 * or refused: the person always decides what goes in their own routine. Kept
 * free of server imports so client components can use it.
 */

/** Above this many habits, a routine carries the gentle size note. */
export const ROUTINE_NOTE_ABOVE = 7;

/** True when a routine of `count` habits should carry the gentle size note. */
export function routineMayBeALot(count: number): boolean {
  return count > ROUTINE_NOTE_ABOVE;
}

/** The note's wording, shared by every place a routine is built or proposed. */
export function routineSizeNote(count: number): string {
  return `This routine has ${count} habits. That may be a lot to hold in one go, but it is your call: keep it as it is, or split it up.`;
}
