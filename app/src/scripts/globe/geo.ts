/* Globe maths and data helpers. Pure: no DOM, so they can be tested. */

export const RAD = Math.PI / 180;
/** Brand motion: one curve, ease-out, 240 ms. */
export const DURATION = 240;
export const SPEED = 5; // auto-spin, degrees per second

export interface LandData { dots: number[]; cidx: number[]; names: string[]; cents: [number, number][] }
export interface GlobeSeat {
  id: string; name: string; lon: number; lat: number; tz: string;
  /** Degrees clockwise from 12: where the cup's handle points. */
  angle: number; turnOrder: number;
  /** People who sit at this seat. */
  people: string[];
}
export interface GlobeCoffee { number: string; name: string; roaster: string; colour: string | null; origins: string[]; status?: string }
export interface Origin { k: number; name: string; lon: number; lat: number; coffees: number[]; colour: string }
export interface View { lon: number; lat: number }
export type Vec3 = [number, number, number];

/** Orthographic projection of lon/lat (radians) for a view centre (degrees). x right, y up, z towards the viewer. */
export function project(lon: number, lat: number, view: View): Vec3 {
  const l = lon - view.lon * RAD, c0 = Math.cos(view.lat * RAD), s0 = Math.sin(view.lat * RAD);
  const cl = Math.cos(lat), sl = Math.sin(lat), cL = Math.cos(l), sL = Math.sin(l);
  return [cl * sL, c0 * sl - s0 * cl * cL, s0 * sl + c0 * cl * cL];
}

export const toVec = (lon: number, lat: number): Vec3 => [
  Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD),
];

/** Mean position on the sphere of some places (degrees). */
export function meanLonLat(pts: readonly { lon: number; lat: number }[]): View {
  const v: Vec3 = [0, 0, 0];
  for (const p of pts) { const u = toVec(p.lon, p.lat); v[0] += u[0]; v[1] += u[1]; v[2] += u[2]; }
  const h = Math.hypot(...v) || 1;
  return { lon: Math.atan2(v[1], v[0]) / RAD, lat: Math.asin(v[2] / h) / RAD };
}

/** Canvas angle in radians (0 = three o'clock, clockwise) of a cup's handle for a seat in degrees clockwise from 12. */
export const seatToHandleRad = (seat: number): number => (((seat % 360) + 360) % 360 - 90) * RAD;

/** Where the handle's outer end sits for a cup of radius r centred at cx, cy. */
export function handlePoint(cx: number, cy: number, r: number, seat: number): [number, number] {
  const t = seatToHandleRad(seat);
  return [cx + r * Math.cos(t), cy + r * Math.sin(t)];
}

/** Seats in turn order: the swap ring runs seat to seat and back to the first. */
export const ringOrder = (seats: readonly GlobeSeat[]): GlobeSeat[] => [...seats].sort((a, b) => a.turnOrder - b.turnOrder);

/** Great-circle arc between two seats, lifted off the surface in the middle. Points are [lon rad, lat rad, radius factor]. */
export function arc(a: { lon: number; lat: number }, b: { lon: number; lat: number }): [number, number, number][] {
  const u = toVec(a.lon, a.lat), v = toVec(b.lon, b.lat);
  const om = Math.acos(Math.min(1, u[0] * v[0] + u[1] * v[1] + u[2] * v[2]));
  const steps = Math.max(12, Math.round(om / RAD)), lift = 0.02 + om * 0.12, pts: [number, number, number][] = [];
  const so = Math.sin(om) || 1;
  for (let k = 0; k <= steps; k++) {
    const t = k / steps, A = Math.sin((1 - t) * om) / so, B = Math.sin(t * om) / so;
    const w: Vec3 = [A * u[0] + B * v[0], A * u[1] + B * v[1], A * u[2] + B * v[2]];
    pts.push([Math.atan2(w[1], w[0]), Math.asin(w[2] / (Math.hypot(...w) || 1)), 1 + lift * Math.sin(Math.PI * t)]);
  }
  return pts;
}

/** Ring of arcs in turn order. */
export function ringArcs(seats: readonly GlobeSeat[]): [number, number, number][][] {
  const o = ringOrder(seats);
  return o.length < 2 ? [] : o.map((s, i) => arc(s, o[(i + 1) % o.length]!));
}

/** Cubic-bezier(0, 0, .2, 1), the brand's ease-out, solved for x. */
export function easeOut(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const x1 = 0, y1 = 0, x2 = 0.2, y2 = 1;
  const bez = (a: number, b: number, s: number) => 3 * a * (1 - s) ** 2 * s + 3 * b * (1 - s) * s * s + s ** 3;
  let lo = 0, hi = 1, s = t;
  for (let i = 0; i < 24; i++) { s = (lo + hi) / 2; const x = bez(x1, x2, s); if (x < t) lo = s; else hi = s; }
  return bez(y1, y2, s);
}

/** Case-insensitive country name -> index in the land data. */
export const countryIndex = (names: readonly string[]): Map<string, number> => new Map(names.map((n, i) => [n.toLowerCase(), i]));

/** Non-draft coffees in number order (later coffees come last). */
export const publicCoffees = (list: readonly GlobeCoffee[]): GlobeCoffee[] =>
  list.filter((c) => c.status !== 'draft').sort((a, b) => a.number.localeCompare(b.number));

/**
 * Origin countries to light. A country shared by several coffees lists them all (in number order)
 * and takes the latest coffee's colour. `tone` adjusts a colour for the theme.
 */
export function resolveOrigins(coffees: readonly GlobeCoffee[], land: Pick<LandData, 'names' | 'cents'>, fallback: string, tone: (hex: string) => string = (h) => h): Origin[] {
  const idx = countryIndex(land.names), by = new Map<number, Origin>();
  coffees.forEach((c, ci) => {
    for (const o of c.origins ?? []) {
      const k = idx.get(String(o).toLowerCase());
      if (k == null) continue;
      let e = by.get(k);
      if (!e) { const [lon, lat] = land.cents[k]!; e = { k, name: land.names[k]!, lon, lat, coffees: [], colour: fallback }; by.set(k, e); }
      if (!e.coffees.includes(ci)) e.coffees.push(ci);
    }
  });
  for (const e of by.values()) e.colour = tone(coffees[e.coffees[e.coffees.length - 1]!]?.colour || fallback);
  return [...by.values()];
}

export interface GlobeOptions {
  transparent: boolean; controls: boolean; caption: boolean;
  /** Hex with #, or null for the brand blue. */
  color: string | null;
  mode: 'cities' | 'coffees';
  theme: 'dark' | 'light' | null;
}

/** Embed options from a query string: ?bg=transparent, ?controls=0, ?caption=0, ?color=HEX, ?mode=coffees, ?theme=. */
export function parseOptions(q: URLSearchParams, hash = ''): GlobeOptions {
  const hex = (q.get('color') ?? '').replace(/^#/, '');
  const theme = q.get('theme');
  return {
    transparent: q.get('bg') === 'transparent',
    controls: q.get('controls') !== '0',
    caption: q.get('caption') !== '0',
    color: /^([0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex) ? '#' + (hex.length === 3 ? hex.replace(/./g, '$&$&') : hex).toUpperCase() : null,
    mode: q.get('mode') === 'coffees' || hash === '#coffees' ? 'coffees' : 'cities',
    theme: theme === 'dark' || theme === 'light' ? theme : null,
  };
}

/** Label side and nudge for a seat: western seats label to the left and sit a little lower so they clear their neighbour. */
export function labelLayout(s: Pick<GlobeSeat, 'lon'>): { side: 1 | -1; dx: number; dy: number } {
  return s.lon < -80 ? { side: -1, dx: -1.3, dy: 1.9 } : { side: 1, dx: 0, dy: 1 };
}

export function localTime(tz: string, d = new Date()): string {
  try { return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: tz }).format(d); } catch { return ''; }
}

/** Index of land dots per country group: -1 for none. */
export function groupDots(cidx: readonly number[], origins: readonly Origin[]): Int16Array {
  const lookup = new Map(origins.map((o, i) => [o.k, i]));
  const out = new Int16Array(cidx.length);
  cidx.forEach((k, i) => { out[i] = lookup.get(k) ?? -1; });
  return out;
}
