import { describe, expect, it } from 'vitest';
import {
  RAD, project, toVec, meanLonLat, seatToHandleRad, handlePoint, ringOrder, ringArcs, easeOut, resolveOrigins,
  publicCoffees, parseOptions, labelLayout, groupDots, type GlobeSeat, type GlobeCoffee,
} from '../src/scripts/globe/geo';

const seat = (id: string, lon: number, lat: number, angle: number, turnOrder: number): GlobeSeat =>
  ({ id, name: id, lon, lat, tz: 'UTC', angle, turnOrder, people: [] });
const seats = [seat('london', -0.13, 51.51, 90, 3), seat('cincinnati', -84.51, 39.1, 270, 1), seat('barcelona', 2.17, 41.39, 180, 4), seat('nyc', -74.01, 40.71, 0, 2)];
const near = (a: number, b: number, d = 1e-9) => expect(Math.abs(a - b)).toBeLessThan(d);

describe('project', () => {
  it('puts the view centre at the middle, facing us', () => {
    const [x, y, z] = project(10 * RAD, 20 * RAD, { lon: 10, lat: 20 });
    near(x, 0); near(y, 0); near(z, 1);
  });
  it('puts the far side behind (z < 0)', () => {
    expect(project(190 * RAD, 0, { lon: 10, lat: 0 })[2]).toBeLessThan(0);
  });
  it('moves east to the right and north up', () => {
    expect(project(30 * RAD, 0, { lon: 0, lat: 0 })[0]).toBeGreaterThan(0);
    expect(project(0, 30 * RAD, { lon: 0, lat: 0 })[1]).toBeGreaterThan(0);
  });
  it('stays on the unit sphere', () => {
    const p = project(-84 * RAD, 39 * RAD, { lon: -40, lat: 28 });
    near(Math.hypot(...p), 1);
  });
});

describe('sphere helpers', () => {
  it('mean of two points on the equator is halfway', () => {
    const m = meanLonLat([{ lon: 0, lat: 0 }, { lon: 90, lat: 0 }]);
    near(m.lon, 45, 1e-6); near(m.lat, 0, 1e-6);
  });
  it('toVec is a unit vector', () => near(Math.hypot(...toVec(33, -12)), 1));
});

describe('seat to handle angle', () => {
  it('maps degrees clockwise from 12 to canvas radians', () => {
    near(seatToHandleRad(0), -Math.PI / 2);   // New York: up
    near(seatToHandleRad(90), 0);             // London: three o'clock
    near(seatToHandleRad(180), Math.PI / 2);  // Barcelona: down
    near(seatToHandleRad(270), Math.PI);      // Cincinnati: left
  });
  it('wraps and handles negatives', () => near(seatToHandleRad(-90), seatToHandleRad(270)));
  it('places the handle end at the right side of the cup', () => {
    const [x, y] = handlePoint(100, 100, 10, 0); near(x, 100); near(y, 90);
    const [x2, y2] = handlePoint(100, 100, 10, 90); near(x2, 110); near(y2, 100);
  });
});

describe('swap ring', () => {
  it('runs in turn order and closes', () => {
    expect(ringOrder(seats).map((s) => s.id)).toEqual(['cincinnati', 'nyc', 'london', 'barcelona']);
    const arcs = ringArcs(seats);
    expect(arcs).toHaveLength(4);
    const [lo, la] = arcs[3]!.at(-1)!;
    near(lo / RAD, -84.51, 1e-6); near(la / RAD, 39.1, 1e-6);
  });
  it('lifts arcs in the middle and not at the ends', () => {
    const a = ringArcs(seats)[0]!;
    near(a[0]![2], 1); near(a.at(-1)![2], 1);
    expect(Math.max(...a.map((p) => p[2]))).toBeGreaterThan(1.01);
  });
});

describe('easeOut', () => {
  it('runs 0 to 1 and eases out', () => {
    expect(easeOut(0)).toBe(0); expect(easeOut(1)).toBe(1);
    expect(easeOut(0.5)).toBeGreaterThan(0.5);
    expect(easeOut(0.3)).toBeLessThan(easeOut(0.6));
  });
});

const land = { names: ['Brazil', 'Ethiopia', 'Colombia', 'Guatemala'], cents: [[-53, -10], [39, 8], [-73, 4], [-90, 15]] as [number, number][] };
const coffee = (number: string, colour: string | null, origins: string[], status = 'tasted'): GlobeCoffee => ({ number, name: number, roaster: 'r', colour, origins, status });

describe('country colour resolution', () => {
  const list = [coffee('01', '#AE8803', ['Brazil', 'Ethiopia', 'Guatemala']), coffee('02', '#008CFF', ['colombia', 'Brazil'])];
  const o = resolveOrigins(list, land, '#1A3FA0');
  const by = (n: string) => o.find((x) => x.name === n)!;
  it('lights each origin once, matching names case-insensitively', () => {
    expect(o.map((x) => x.name).sort()).toEqual(['Brazil', 'Colombia', 'Ethiopia', 'Guatemala']);
  });
  it('a shared country lists every coffee and takes the latest colour', () => {
    expect(by('Brazil').coffees).toEqual([0, 1]);
    expect(by('Brazil').colour).toBe('#008CFF');
    expect(by('Ethiopia').colour).toBe('#AE8803');
  });
  it('ignores unknown countries and falls back for coffees with no colour', () => {
    const r = resolveOrigins([coffee('03', null, ['Atlantis', 'Colombia'])], land, '#1A3FA0');
    expect(r).toHaveLength(1); expect(r[0]!.colour).toBe('#1A3FA0');
  });
  it('applies the theme tone', () => {
    expect(resolveOrigins(list, land, '#000', (h) => h.toLowerCase())[0]!.colour).toBe('#008cff');
  });
  it('groups dots by origin', () => {
    const g = groupDots([0, 1, 2, -1, 9], o);
    expect(g[3]).toBe(-1); expect(g[4]).toBe(-1); expect(g[0]).toBeGreaterThanOrEqual(0);
  });
});

describe('publicCoffees', () => {
  it('drops drafts and sorts by number', () => {
    const r = publicCoffees([coffee('03', null, [], 'draft'), coffee('02', null, []), coffee('01', null, [])]);
    expect(r.map((c) => c.number)).toEqual(['01', '02']);
  });
});

describe('embed options', () => {
  it('defaults', () => {
    expect(parseOptions(new URLSearchParams(''))).toEqual({ transparent: false, controls: true, caption: true, color: null, mode: 'cities', theme: null });
  });
  it('reads every option', () => {
    const o = parseOptions(new URLSearchParams('bg=transparent&controls=0&caption=0&color=0f2&mode=coffees&theme=dark'));
    expect(o).toEqual({ transparent: true, controls: false, caption: false, color: '#00FF22', mode: 'coffees', theme: 'dark' });
  });
  it('rejects bad colours and themes; #coffees opens the coffees view', () => {
    const o = parseOptions(new URLSearchParams('color=zzz&theme=pink'), '#coffees');
    expect(o.color).toBeNull(); expect(o.theme).toBeNull(); expect(o.mode).toBe('coffees');
  });
});

describe('labelLayout', () => {
  it('labels the western seat to the left', () => {
    expect(labelLayout({ lon: -84.5 }).side).toBe(-1);
    expect(labelLayout({ lon: -74 }).side).toBe(1);
  });
});
