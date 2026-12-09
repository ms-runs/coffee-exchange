/* The card maker's data: blank and from-the-record cards, lookup results to card, card to save payload.
   Pure (no DOM), so it runs in vitest. */
import type { Coffee } from './db';
import { slugify } from './bags';
import type { BagPhoto, CardData } from './card-layout';
import type { LookupResult } from './lookup';

export const DEFAULT_ROWS = ['Origin', 'Process', 'Variety', 'Altitude', 'Roast', 'Harvest'];
export const BLUE = '#1A3FA0';

export interface CardState extends CardData {
  /** The coffee this card came from, when it was started from the record. */
  from: string | null;
  /** Status to save with. */
  status: string;
  link: string;
  origins: string[];
  /** The Origin row text that `origins` was derived from. */
  originText: string;
  /** Stored key of the photo already on the record (bags/NN-slug.jpg). */
  bagKey: string | null;
  /** True when bagImage is a photo that has not been uploaded yet. */
  photoNew: boolean;
}

export const blankCard = (number = '', pickedBy = ''): CardState => ({
  number, name: '', roaster: '', roasterCity: '', pickedBy, colour: BLUE, details: DEFAULT_ROWS.map((l) => [l, '']),
  tastingNotes: [], bagImage: null, from: null, status: 'planned', link: '', origins: [], originText: '', bagKey: null, photoNew: false,
});

export const pad2 = (n: string | number): string => String(n ?? '').trim().padStart(2, '0');

export function nextNumber(numbers: string[]): string {
  return pad2(Math.max(0, ...numbers.map((n) => parseInt(n, 10) || 0)) + 1);
}

export function fromCoffee(c: Coffee, personName: (id: string | null) => string): CardState {
  const originRow = c.details.find((r) => /^origins?$/i.test(r[0]));
  return {
    number: c.number, name: c.name, roaster: c.roaster, roasterCity: c.roasterCity, pickedBy: personName(c.pickedBy),
    colour: (c.colour || BLUE).toUpperCase(),
    details: c.details.length ? c.details.map((r) => [r[0], r[1]]) : DEFAULT_ROWS.map((l) => [l, '']),
    tastingNotes: [...c.tastingNotes], bagImage: null, from: c.number, status: c.status, link: c.link ?? '',
    origins: [...c.origins], originText: originRow?.[1] ?? '', bagKey: c.bagImage, photoNew: false,
  };
}

const ORDER = ['Origin', 'Blend', 'Process', 'Variety', 'Altitude', 'Roast', 'Harvest', 'Producer', 'Style'];

/** A fresh card from a lookup. Only rows the shop gave are added (empty rows print as dashes). Keeps number and picker. */
export function applyLookup(prev: CardState, d: LookupResult, link: string, number: string): CardState {
  const next = blankCard(number, prev.pickedBy);
  const got = Object.fromEntries(d.details);
  next.name = d.name; next.roaster = d.roaster; next.roasterCity = d.roasterCity;
  next.details = ORDER.filter((l) => got[l]).map((l) => [l, got[l]!]);
  d.details.forEach(([l, v]) => { if (!ORDER.includes(l)) next.details.push([l, v]); });
  next.tastingNotes = d.tastingNotes;
  next.origins = d.origins; next.originText = got.Origin ?? '';
  next.link = d.url || link;
  return next;
}

/** "Filled origin, process and bag photo from X. Not on the page: ..." */
export function lookupSummary(d: LookupResult, photo: boolean, fallbackHost: string): string {
  const filled = d.details.map((r) => r[0].toLowerCase());
  if (d.tastingNotes.length) filled.push('tasting notes');
  if (photo) filled.push('bag photo');
  const list = filled.length > 1 ? `${filled.slice(0, -1).join(', ')} and ${filled[filled.length - 1]}` : (filled[0] ?? 'the name');
  const got = new Set(d.details.map((r) => r[0]));
  const missing = ['Origin', 'Process', 'Roast'].filter((l) => !got.has(l)).map((l) => l.toLowerCase());
  if (!d.tastingNotes.length) missing.push('tasting notes');
  return `Filled ${list} from ${d.roaster || fallbackHost}.${missing.length ? ` Not on the page: ${missing.join(', ')}.` : ''} Check it against the bag before printing.`;
}

/** The body for POST /api/coffees/save. `bagImage` is the key from /api/bags, or the existing one. */
export function toSavePayload(c: CardState, bagKey: string | null, replace: boolean): Record<string, unknown> {
  const origin = c.details.find((r) => /^origins?$/i.test((r[0] ?? '').trim()))?.[1] ?? '';
  return {
    replace,
    coffee: {
      number: pad2(c.number), name: c.name.trim(), roaster: c.roaster, roasterCity: c.roasterCity, pickedBy: c.pickedBy || null,
      colour: c.colour, status: c.status,
      origins: c.origins.length && origin === c.originText ? c.origins : origin ? origin.split(/,|\band\b|\//).map((s) => s.trim()).filter(Boolean) : [],
      details: c.details.filter((r) => r[0].trim() && r[1].trim()),
      tastingNotes: c.tastingNotes, bagImage: bagKey, link: c.link,
    },
  };
}

export const fileSlug = (c: Pick<CardData, 'number' | 'name'>): string => `coffee-${pad2(c.number || '0')}-${slugify(c.name)}`;

export type { BagPhoto };
