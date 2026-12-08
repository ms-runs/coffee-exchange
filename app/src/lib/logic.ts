/* Pure helpers for the record, the coffee page and the manage page. No database or Cloudflare imports,
   so they run in vitest. Wording follows docs/rebuild/BRAND.md. */
import type { CoffeeStatus, TurnStatus } from './db';

export const STATUSES: CoffeeStatus[] = ['draft', 'planned', 'posted', 'tasting', 'tasted', 'archived'];
export const STATUS_LABELS: Record<CoffeeStatus, string> = {
  draft: 'Draft', planned: 'Planned', posted: 'In the post', tasting: 'Tasting', tasted: 'Tasted', archived: 'Archived',
};
export const TURN_FLOW: TurnStatus[] = ['open', 'posted', 'tasting', 'done'];
export const TURN_LABELS: Record<TurnStatus, string> = { open: 'Open', posted: 'Posted', tasting: 'Tasting', done: 'Done' };

/** A status from a query string, or null. Drafts are only for members. */
export function parseStatus(value: string | null | undefined, member: boolean): CoffeeStatus | null {
  const s = STATUSES.find((x) => x === value);
  if (!s) return null;
  return s === 'draft' && !member ? null : s;
}

/** Who picks next: the person whose seat follows the last picker's seat in turn_order (wrapping round).
    Only active people with a seat take part. With no last picker, or one who is no longer in the order, the first seat goes. */
export function nextPicker<P extends { id: string; seatId: string | null; active: boolean }>(
  seats: { id: string; turnOrder: number }[],
  people: P[],
  lastPickerId: string | null,
): P | null {
  const order = [...seats].sort((a, b) => a.turnOrder - b.turnOrder);
  const queue = order
    .map((s) => people.find((p) => p.active && p.seatId === s.id))
    .filter((p): p is P => !!p);
  if (queue.length === 0) return null;
  const at = queue.findIndex((p) => p.id === lastPickerId);
  return queue[at === -1 ? 0 : (at + 1) % queue.length];
}

/** Mean of 1 to 10 scores, or null with none. */
export function average(scores: number[]): number | null {
  return scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null;
}

/** "8.0 from 3 of us", or null with no ratings. One rating reads "8.0 from 1 of us". */
export function ratingSummary(scores: number[]): string | null {
  const avg = average(scores);
  return avg === null ? null : `${avg.toFixed(1)} from ${scores.length} of us`;
}

/** Active people who have not rated yet, in the order given. */
export function waitingOn<P extends { id: string; active: boolean }>(people: P[], ratedIds: string[]): P[] {
  const done = new Set(ratedIds);
  return people.filter((p) => p.active && !done.has(p.id));
}

/** "Ben", "Ben and Sergio", "Ben, Sergio and Miguel". */
export function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** "Waiting on Ben and Sergio", or null when nobody is waited on. */
export function waitingText(names: string[]): string | null {
  return names.length ? `Waiting on ${joinNames(names)}` : null;
}

/** A picker is named but no turn confirms it (all three first coffees carry Miguel as a stand-in). */
export const isPlaceholder = (c: { pickedBy: string | null; turnId: number | null }): boolean => !!c.pickedBy && c.turnId === null;

/** The next status in the turn flow, or null at the end. */
export function nextTurnStatus(s: TurnStatus): TurnStatus | null {
  const i = TURN_FLOW.indexOf(s);
  return i >= 0 && i < TURN_FLOW.length - 1 ? TURN_FLOW[i + 1] : null;
}

/** Next coffee number, "04" after "03". */
export const nextNumber = (numbers: string[]): string =>
  String(Math.max(0, ...numbers.map((n) => parseInt(n, 10) || 0)) + 1).padStart(2, '0');

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "2026-12-08 10:00:00" or "2026-12-08" to "8 Dec"; the input back when it does not parse. */
export function shortDate(iso: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? '');
  return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]}` : String(iso ?? '');
}

/** "Ben, 8 Dec": how a turn is named in lists, since turns carry no numbers. */
export const turnLabel = (pickerName: string, createdAt: string): string => `${pickerName}, ${shortDate(createdAt)}`;

/** Only same-site paths survive as a login redirect; anything else goes home. */
export function safeNext(value: string | null | undefined): string {
  const v = value ?? '';
  if (!v.startsWith('/') || v.startsWith('//') || v.includes('\\') || /[\u0000-\u001f]/.test(v)) return '/';
  return v;
}

/** First letter, upper case. */
export const initial = (name: string): string => name.trim().charAt(0).toUpperCase();
