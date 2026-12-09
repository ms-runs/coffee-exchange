/* Taking a coffee off the record. Pure helpers (no Cloudflare imports) so the rules run in vitest;
   the route in pages/api/coffees/[number]/remove.ts feeds them from D1 and runs the statements as one batch. */

export interface RemoveState {
  /** Ratings on this coffee. */
  reviews: number;
  /** The coffee's bag photo key, e.g. 'bags/02-companion.jpg', or null. */
  bagKey: string | null;
  /** How many other coffees point at the same photo key. */
  bagSharedWith: number;
}

export type RemovePlan =
  | { ok: true; statements: [sql: string, params: unknown[]][]; deletesReviews: number }
  | { ok: false; status: 409; body: { error: string; reviews: number } };

/** '3' -> '03'; null when it is not a coffee number. */
export const coffeeNumber = (raw: unknown): string | null => {
  const s = String(raw ?? '');
  return /^\d{1,3}$/.test(s) ? s.padStart(2, '0') : null;
};

export const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

/**
 * What to run, in order. Ratings block the removal unless the caller said to take them too.
 * Turns keep no pointer to a coffee (coffees.turn_id points the other way), so deleting the row unlinks it from its turn.
 */
export function planRemove(number: string, s: RemoveState, withReviews: boolean): RemovePlan {
  if (s.reviews > 0 && !withReviews) {
    return {
      ok: false,
      status: 409,
      body: { error: `Coffee ${number} has ${plural(s.reviews, 'rating', 'ratings')}.`, reviews: s.reviews },
    };
  }
  const statements: [string, unknown[]][] = [];
  if (s.reviews > 0) statements.push(['DELETE FROM reviews WHERE number = ?1', [number]]);
  if (s.bagKey && s.bagSharedWith === 0) statements.push(['DELETE FROM bag_images WHERE key = ?1', [s.bagKey]]);
  statements.push(['DELETE FROM coffees WHERE number = ?1', [number]]);
  return { ok: true, statements, deletesReviews: s.reviews };
}
