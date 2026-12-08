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
