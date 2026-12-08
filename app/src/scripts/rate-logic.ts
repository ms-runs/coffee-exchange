/* Pure logic for the rate page: no DOM, no Astro. Ported from ratings/index.html.
   Local copies of anything that also lives in lib/ (such as the 1 to 10 limits) are noted where used. */

export const SCALE = 10;
export const AGAIN = [['yes', 'Yes'], ['maybe', 'Maybe'], ['no', 'No']] as const;
export type Again = '' | 'yes' | 'maybe' | 'no';

/** Score words under the big number. Index = score. */
export const SCORE_WORDS = ['', 'Not for me', 'Not for me', 'Not for me', 'Fine', 'Fine', 'Good', 'Really good', 'Really good', 'Exceptional', 'Exceptional'];

export const QUICK_VERDICTS = ['Best so far', 'Would buy again', 'Great with milk', 'Interesting, not for every day', 'Not for me'];

export const NOTE_GROUPS: [string, string[]][] = [
  ['Fruity', ['Berry', 'Cherry', 'Citrus', 'Stone fruit', 'Apple', 'Tropical', 'Dried fruit', 'Grape']],
  ['Sweet', ['Chocolate', 'Cocoa', 'Caramel', 'Toffee', 'Honey', 'Brown sugar', 'Vanilla', 'Molasses']],
  ['Nutty', ['Almond', 'Hazelnut', 'Peanut', 'Marzipan']],
  ['Floral', ['Jasmine', 'Black tea', 'Rose', 'Lavender']],
  ['Spice and roast', ['Cinnamon', 'Clove', 'Pepper', 'Toast', 'Smoky', 'Tobacco']],
  ['Other', ['Earthy', 'Herbal', 'Winey', 'Savoury']],
  ['Texture', ['Creamy', 'Juicy', 'Silky', 'Syrupy', 'Clean', 'Dry']],
];

export const PROFILE: { key: string; label: string; lo: string; hi: string; tip: string }[] = [
  { key: 'acidity', label: 'Acidity', lo: 'Flat', hi: 'Bright', tip: 'The bright, tangy lift you feel at the sides of your tongue, like citrus or green apple. Flat is mellow and round; bright is lively and juicy.' },
  { key: 'body', label: 'Body', lo: 'Light', hi: 'Heavy', tip: 'How heavy the coffee feels in your mouth. Light is like tea or skimmed milk; heavy is like whole milk or syrup.' },
  { key: 'sweetness', label: 'Sweetness', lo: 'Low', hi: 'High', tip: 'Natural sweetness, with no sugar added: caramel, honey, ripe fruit. Low tastes dry; high tastes rich and rounded.' },
  { key: 'bitterness', label: 'Bitterness', lo: 'Low', hi: 'High', tip: 'The dark chocolate or grapefruit-pith edge. A little is pleasant; a lot usually means a dark roast or a brew that ran too long.' },
  { key: 'finish', label: 'Finish', lo: 'Short', hi: 'Long', tip: 'How long the taste stays after you swallow. Short fades quickly; long lingers.' },
];

export const METHODS = ['Espresso', 'Milk drink', 'Pour-over', 'AeroPress', 'French press', 'Moka pot', 'Drip machine', 'Cold brew'];

export interface BrewFields { dose: string; water: string; grinder: string; setting: string; temp: string; time: string }
export interface RateState {
  score: number | null; verdict: string; tasting: string[]; profile: Record<string, number>;
  method: string[]; brew: BrewFields; recipe: string; again: Again; notes: string;
}

export const blankBrew = (): BrewFields => ({ dose: '', water: '', grinder: '', setting: '', temp: '', time: '' });
export const blankState = (): RateState => ({
  score: null, verdict: '', tasting: [], profile: {}, method: [], brew: blankBrew(), recipe: '', again: '', notes: '',
});

/** "15,5" and " 15.5 " both mean 15.5. Returns NaN for anything else. */
export function parseDecimal(s: string): number {
  const t = String(s ?? '').trim().replace(',', '.');
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
}

/** Water over coffee, as "1:16.7" (one decimal, a trailing .0 dropped). Empty when either is missing. */
export function ratio(dose: string | number, water: string | number): string {
  const d = typeof dose === 'number' ? dose : parseDecimal(dose);
  const w = typeof water === 'number' ? water : parseDecimal(water);
  if (!(d > 0) || !(w > 0)) return '';
  return '1:' + (w / d).toFixed(1).replace(/\.0$/, '');
}

export function toggle(list: readonly string[], v: string): string[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

/** A note typed by hand: trimmed, first letter up, 40 characters. Empty when blank. */
export function ownNote(s: string): string {
  const t = String(s ?? '').trim().slice(0, 40);
  return t ? t[0]!.toUpperCase() + t.slice(1) : '';
}

/** Tasting notes that are not in the grouped lists, in the order picked. */
export function ownNotes(tasting: readonly string[]): string[] {
  const known = new Set(NOTE_GROUPS.flatMap(([, l]) => l));
  return tasting.filter((t) => !known.has(t));
}

/** True when the roaster lists this note (case-insensitive). */
export const roasterLists = (roaster: readonly string[], note: string): boolean =>
  roaster.some((r) => r.trim().toLowerCase() === note.toLowerCase());

export type Errors = Partial<Record<'score' | 'dose' | 'water' | 'temp' | 'time' | 'form', string>>;

/** Same limits as POST /api/reviews (score 1 to 10, dose 1 to 100 g, water 1 to 2000 g, temp 40 to 100 C, time m:ss). */
export function validate(s: RateState): Errors {
  const e: Errors = {};
  if (!Number.isInteger(s.score) || (s.score as number) < 1 || (s.score as number) > SCALE) e.score = `Pick a score from 1 to ${SCALE}.`;
  const range = (key: 'dose' | 'water' | 'temp', lo: number, hi: number, unit: string) => {
    const raw = s.brew[key].trim();
    if (!raw) return;
    const n = parseDecimal(raw);
    if (!Number.isFinite(n) || n < lo || n > hi) e[key] = `Use ${lo} to ${hi}${unit}.`;
  };
  range('dose', 1, 100, ' g');
  range('water', 1, 2000, ' g');
  range('temp', 40, 100, ' °C');
  const t = s.brew.time.trim();
  if (t && !/^\d{1,2}:\d{2}$/.test(t)) e.time = 'Use minutes and seconds, like 2:30.';
  return e;
}

export interface Payload {
  number: string; date: string; score: number; verdict: string; tasting: string[];
  profile: Record<string, number>; method: string[]; brew: Record<string, number | string>;
  recipe: string; again: string | null; notes: string;
}

/** The JSON body for POST /api/reviews. Call after validate() finds no errors. */
export function toPayload(number: string, s: RateState, date: string): Payload {
  const brew: Record<string, number | string> = {};
  for (const k of ['dose', 'water', 'temp'] as const) {
    const n = parseDecimal(s.brew[k]);
    if (Number.isFinite(n)) brew[k] = n;
  }
  for (const k of ['grinder', 'setting', 'time'] as const) {
    const v = s.brew[k].trim();
    if (v) brew[k] = v;
  }
  return {
    number, date, score: s.score as number, verdict: s.verdict.trim(), tasting: s.tasting,
    profile: { ...s.profile }, method: s.method, brew, recipe: s.recipe.trim(), again: s.again || null, notes: s.notes.trim(),
  };
}

const clean = (v: unknown, max: number) => String(v ?? '').slice(0, max);
const list = (v: unknown, n: number, max: number): string[] =>
  (Array.isArray(v) ? v : []).map((x) => clean(x, max).trim()).filter(Boolean).slice(0, n);
const numText = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? String(v) : typeof v === 'string' ? v : '');

/** A state from untrusted JSON (a stored draft, or a review row). Unknown or bad fields fall back to blank. */
export function normaliseState(raw: unknown): RateState {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, any>;
  const out = blankState();
  const score = Number(r.score);
  out.score = Number.isInteger(score) && score >= 1 && score <= SCALE ? score : null;
  out.verdict = clean(r.verdict, 80);
  out.tasting = list(r.tasting, 40, 40);
  out.method = list(r.method, 10, 30);
  for (const p of PROFILE) {
    const v = Number(r.profile?.[p.key]);
    if (Number.isInteger(v) && v >= 1 && v <= 5) out.profile[p.key] = v;
  }
  const b = (r.brew && typeof r.brew === 'object' ? r.brew : {}) as Record<string, unknown>;
  for (const k of Object.keys(out.brew) as (keyof BrewFields)[]) out.brew[k] = clean(numText(b[k]), 40);
  out.recipe = clean(r.recipe, 200);
  out.again = r.again === 'yes' || r.again === 'maybe' || r.again === 'no' ? r.again : '';
  out.notes = clean(r.notes, 4000);
  return out;
}

export const stateFromReview = normaliseState;

export const sameState = (a: RateState, b: RateState): boolean => JSON.stringify(normaliseState(a)) === JSON.stringify(normaliseState(b));

/** True when nothing has been filled in. */
export const isBlank = (s: RateState): boolean => sameState(s, blankState());

export const draftKey = (personId: string, number: string): string => `round-rate:${personId}:${number}`;

export function serialiseDraft(s: RateState, now: number = Date.now()): string {
  return JSON.stringify({ v: 1, savedAt: now, state: s });
}

/** Null when the text is missing, not JSON, or the wrong version. */
export function parseDraft(text: string | null | undefined): { savedAt: number; state: RateState } | null {
  if (!text) return null;
  try {
    const d = JSON.parse(text);
    if (!d || d.v !== 1 || typeof d.state !== 'object') return null;
    return { savedAt: Number(d.savedAt) || 0, state: normaliseState(d.state) };
  } catch {
    return null;
  }
}

/** "15 g : 250 g (1:16.7) · Comandante 24 clicks · 94 °C · 2:40 · 30 s bloom" */
export function brewLine(b: BrewFields, recipe = ''): string {
  const dose = parseDecimal(b.dose), water = parseDecimal(b.water);
  const amounts = Number.isFinite(dose) && Number.isFinite(water) ? `${dose} g : ${water} g (${ratio(dose, water)})`
    : Number.isFinite(dose) ? `${dose} g` : Number.isFinite(water) ? `${water} g water` : '';
  const temp = parseDecimal(b.temp);
  return [amounts, [b.grinder.trim(), b.setting.trim()].filter(Boolean).join(' '), Number.isFinite(temp) ? `${temp} °C` : '', b.time.trim(), recipe.trim()]
    .filter(Boolean).join(' · ');
}

export const profileLine = (p: Record<string, number>, sep = ', '): string =>
  PROFILE.filter(({ key }) => p[key]).map(({ key, label }) => `${label} ${p[key]}/5`).join(sep);

const AGAIN_WORD: Record<string, string> = { yes: 'Yes', maybe: 'Maybe', no: 'No' };
const brewedText = (s: RateState) => [s.method.join(', '), brewLine(s.brew, s.recipe)].filter(Boolean).join(' · ');

export interface CoffeeRef { number: string; name: string; roaster: string }

/** Text for the group chat. Blank parts are left out. */
export function chatText(coffee: CoffeeRef, by: string, city: string | null, s: RateState): string {
  return [
    `Coffee ${coffee.number}, ${coffee.name} (${coffee.roaster}): ${s.score}/10`,
    `From ${by}${city ? ', ' + city : ''}`,
    s.verdict.trim() ? `"${s.verdict.trim()}"` : '',
    s.tasting.length ? `Tasted: ${s.tasting.join(', ')}` : '',
    profileLine(s.profile) ? `Profile: ${profileLine(s.profile)}` : '',
    brewedText(s) ? `Brewed: ${brewedText(s)}` : '',
    s.again ? `Buy a bag: ${AGAIN_WORD[s.again]}` : '',
    s.notes.trim() ? `\n${s.notes.trim()}` : '',
  ].filter(Boolean).join('\n');
}

/** Label and value pairs for the saved summary. Blank rows are left out. */
export function summaryRows(s: RateState): [string, string][] {
  const rows: [string, string][] = [
    ['Tasted', s.tasting.join(', ')],
    ['Profile', profileLine(s.profile, ' · ')],
    ['Brewed', brewedText(s)],
    ['Buy a bag', s.again ? AGAIN_WORD[s.again]! : ''],
    ['Notes', s.notes.trim()],
  ];
  return rows.filter(([, v]) => v);
}

/** Which field an API error message belongs to. The API sends one string, so match on its wording. */
export function fieldForError(message: string): keyof Errors {
  return /^score\b/i.test(message) ? 'score' : 'form';
}
