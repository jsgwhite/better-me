/**
 * Ids for rows the person creates, in the style of the fixture ids (`m_gym`,
 * `g_sleep`): a short prefix plus a random suffix. The prefix keeps ids
 * self-describing in the database and in a URL; the suffix is short because a
 * single person's store never approaches collision territory.
 *
 * Pure. `crypto.randomUUID` is in Node and every browser this app targets.
 */
export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
}
