/* Until D1 v2 is live, pages read the current site's JSON (data/ at the repo root).
   Replace with queries in src/lib/db.ts once the migration has run. */
import coffeesJson from '../../../data/coffees.json';
import peopleJson from '../../../data/people.json';
import citiesJson from '../../../data/cities.json';

export interface Coffee {
  number: string; name: string; roaster: string; roasterCity: string;
  pickedBy: string | null; colour: string | null; origins: string[];
  details: [string, string][]; tastingNotes: string[]; bagImage: string | null; link: string | null;
}
export const coffees = coffeesJson.coffees as Coffee[];
export const people = peopleJson.people;
export const cities = citiesJson.cities;

export function seatFor(name: string | null): number | null {
  if (!name) return null;
  const p = people.find((x) => x.name.toLowerCase() === name.toLowerCase());
  const c = p && cities.find((x) => x.id === p.city);
  return c ? c.seat : null;
}
export const nextNumber = () =>
  String(Math.max(0, ...coffees.map((c) => parseInt(c.number, 10) || 0)) + 1).padStart(2, '0');

/* ---- helpers for pages (swap for D1 queries later) ---- */
export type Status = 'draft' | 'planned' | 'posted' | 'tasting' | 'tasted' | 'archived';
export const STATUSES: Status[] = ['draft', 'planned', 'posted', 'tasting', 'tasted', 'archived'];
/** A coffee's status, or null while the data carries none. */
export const statusOf = (c: Coffee): Status | null => {
  const s = (c as Coffee & { status?: string }).status;
  return STATUSES.includes(s as Status) ? (s as Status) : null;
};
export const getCoffee = (number: string): Coffee | undefined => coffees.find((c) => c.number === number);
export const bagUrl = (c: Coffee): string | null => (c.bagImage ? c.bagImage.replace(/^\/?assets\/bags\//, '/bags/') : null);
export const cityFor = (personId: string) => {
  const p = people.find((x) => x.id === personId);
  return p ? cities.find((x) => x.id === p.city) ?? null : null;
};
/** Ratings per coffee; empty until the data layer lands. */
export const ratingsFor = (_number: string): { by: string; score: number; notes: string }[] => [];
