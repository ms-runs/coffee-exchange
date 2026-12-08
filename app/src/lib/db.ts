/* Typed queries over the D1 binding (DB). Mirrors app/db/migrations/0001_v2.sql, JSON columns parsed.
   Bindings come from `cloudflare:workers` (Astro 7 + @astrojs/cloudflare 14); no Astro.locals.runtime. */
import { env } from 'cloudflare:workers';

export type CoffeeStatus = 'draft' | 'planned' | 'posted' | 'tasting' | 'tasted' | 'archived';
export type TurnStatus = 'open' | 'posted' | 'tasting' | 'done';

export interface Seat {
  id: string; name: string; lon: number; lat: number; tz: string;
  /** Degrees clockwise from 12. */
  angle: number;
  turnOrder: number;
}
export interface Person {
  id: string; name: string; seatId: string | null; bio: string;
  linkLabel: string | null; linkUrl: string | null; active: boolean;
}
export interface Turn {
  id: number; pickerId: string; status: TurnStatus;
  postedOn: string | null; closedOn: string | null; createdAt: string;
}
export interface Coffee {
  number: string; status: CoffeeStatus; turnId: number | null; pickedBy: string | null;
  name: string; roaster: string; roasterCity: string; colour: string | null;
  origins: string[]; details: [string, string][]; tastingNotes: string[];
  /** R2 key, e.g. 'bags/02-companion.jpg'. */
  bagImage: string | null; link: string | null;
  createdAt: string; updatedAt: string;
}
export interface Review {
  id: number; number: string; personId: string; date: string; score: number; verdict: string;
  tasting: string[]; profile: Record<string, unknown>; method: string[]; brew: Record<string, unknown>;
  recipe: string; again: string | null; notes: string; createdAt: string; updatedAt: string;
}

const db = () => env.DB;

function parse<T>(text: string | null | undefined, fallback: T): T {
  if (!text) return fallback;
  try { return JSON.parse(text) as T; } catch { return fallback; }
}

type Row = Record<string, any>;

const toSeat = (r: Row): Seat => ({ id: r.id, name: r.name, lon: r.lon, lat: r.lat, tz: r.tz, angle: r.angle, turnOrder: r.turn_order });
const toPerson = (r: Row): Person => ({
  id: r.id, name: r.name, seatId: r.seat_id, bio: r.bio, linkLabel: r.link_label, linkUrl: r.link_url, active: !!r.active,
});
const toTurn = (r: Row): Turn => ({
  id: r.id, pickerId: r.picker_id, status: r.status, postedOn: r.posted_on, closedOn: r.closed_on, createdAt: r.created_at,
});
const toCoffee = (r: Row): Coffee => ({
  number: r.number, status: r.status, turnId: r.turn_id, pickedBy: r.picked_by, name: r.name,
  roaster: r.roaster, roasterCity: r.roaster_city, colour: r.colour,
  origins: parse(r.origins, []), details: parse(r.details, []), tastingNotes: parse(r.tasting_notes, []),
  bagImage: r.bag_image, link: r.link, createdAt: r.created_at, updatedAt: r.updated_at,
});
const toReview = (r: Row): Review => ({
  id: r.id, number: r.number, personId: r.person_id, date: r.date, score: r.score, verdict: r.verdict,
  tasting: parse(r.tasting, []), profile: parse(r.profile, {}), method: parse(r.method, []), brew: parse(r.brew, {}),
  recipe: r.recipe, again: r.again, notes: r.notes, createdAt: r.created_at, updatedAt: r.updated_at,
});

/** Drafts are left out unless includeDrafts is true. An explicit status filter wins over that. */
export async function listCoffees(opts: { status?: CoffeeStatus; includeDrafts?: boolean } = {}): Promise<Coffee[]> {
  const where: string[] = [];
  const args: string[] = [];
  if (opts.status) { where.push('status = ?'); args.push(opts.status); }
  else if (!opts.includeDrafts) where.push("status <> 'draft'");
  const sql = `SELECT * FROM coffees${where.length ? ' WHERE ' + where.join(' AND ') : ''} ORDER BY number`;
  const { results } = await db().prepare(sql).bind(...args).all<Row>();
  return results.map(toCoffee);
}

export async function getCoffee(number: string): Promise<Coffee | null> {
  const r = await db().prepare('SELECT * FROM coffees WHERE number = ?').bind(number).first<Row>();
  return r ? toCoffee(r) : null;
}

export async function listPeople(): Promise<Person[]> {
  const { results } = await db()
    .prepare('SELECT p.* FROM people p LEFT JOIN seats s ON s.id = p.seat_id ORDER BY s.turn_order, p.name')
    .all<Row>();
  return results.map(toPerson);
}

export async function listSeats(): Promise<Seat[]> {
  const { results } = await db().prepare('SELECT * FROM seats ORDER BY turn_order').all<Row>();
  return results.map(toSeat);
}

export async function listTurns(): Promise<Turn[]> {
  const { results } = await db().prepare('SELECT * FROM turns ORDER BY id').all<Row>();
  return results.map(toTurn);
}

/** The turn in progress (not done): the latest one, or null when no turn is open. */
export async function currentTurn(): Promise<Turn | null> {
  const r = await db().prepare("SELECT * FROM turns WHERE status <> 'done' ORDER BY id DESC LIMIT 1").first<Row>();
  return r ? toTurn(r) : null;
}

export async function reviewsFor(number: string): Promise<Review[]> {
  const { results } = await db().prepare('SELECT * FROM reviews WHERE number = ? ORDER BY created_at, id').bind(number).all<Row>();
  return results.map(toReview);
}

/** Person ids with a review for this coffee. */
export async function whoHasRated(number: string): Promise<string[]> {
  const { results } = await db().prepare('SELECT person_id FROM reviews WHERE number = ? ORDER BY created_at, id').bind(number).all<Row>();
  return results.map((r) => r.person_id as string);
}

/** Every rating as {number, personId, score}, for the record and manage pages (one query, not one per coffee). */
export async function allRatings(): Promise<{ number: string; personId: string; score: number }[]> {
  const { results } = await db().prepare('SELECT number, person_id, score FROM reviews ORDER BY created_at, id').all<Row>();
  return results.map((r) => ({ number: r.number, personId: r.person_id, score: r.score }));
}

/** Names that can log in, in sign-up order (the login page's picker). */
export async function listMembers(): Promise<string[]> {
  const { results } = await db().prepare('SELECT name FROM reviewers WHERE active = 1 ORDER BY id').all<Row>();
  return results.map((r) => r.name as string);
}
