import { describe, expect, it } from 'vitest';
import { CUTS, cupSvg, cutFor, lockup, mark } from '../src/brand/mark';

/** End point (x, y) of the handle path, rounded. */
function handleEnd(svg: string): [number, number] {
  const m = svg.match(/<path d="M[-\d.]+ [-\d.]+L([-\d.]+) ([-\d.]+)"/);
  if (!m) throw new Error('no handle');
  return [Math.round(Number(m[1])), Math.round(Number(m[2]))];
}

describe('cutFor', () => {
  it('uses 40 and 20 as thresholds', () => {
    expect(cutFor(40)).toBe('regular');
    expect(cutFor(39)).toBe('small');
    expect(cutFor(20)).toBe('small');
    expect(cutFor(19)).toBe('micro');
    expect(cutFor(16)).toBe('micro');
  });
});

describe('handle seats', () => {
  const reach = 72 + CUTS.regular.hl;
  it('points up, right, down, left', () => {
    expect(handleEnd(cupSvg({ seat: 0 }))).toEqual([0, -reach]);
    expect(handleEnd(cupSvg({ seat: 90 }))).toEqual([reach, 0]);
    expect(handleEnd(cupSvg({ seat: 180 }))).toEqual([0, reach]);
    expect(handleEnd(cupSvg({ seat: 270 }))).toEqual([-reach, 0]);
  });
  it('defaults to 90 (three o’clock)', () => {
    expect(handleEnd(cupSvg())).toEqual([reach, 0]);
  });
  it('null seat hides the handle', () => {
    const s = cupSvg({ seat: null });
    expect(s).not.toContain('<path');
    expect(s.match(/<circle/g)).toHaveLength(2);
  });
});

describe('empty cup', () => {
  it('has no handle and no disc, only the rim', () => {
    const s = cupSvg({ empty: true, seat: 90, coffee: '#AE8803' });
    expect(s).not.toContain('<path');
    expect(s.match(/<circle/g)).toHaveLength(1);
    expect(s).toContain('fill="none"');
    expect(s).not.toContain('#AE8803');
  });
});

describe('disc', () => {
  it('uses the coffee colour for the disc and the rim colour for the rim', () => {
    const s = cupSvg({ color: '#10162A', coffee: '#AE8803' });
    expect(s).toContain('fill="#AE8803"');
    expect(s).toContain('stroke="#10162A"');
  });
});

describe('lockup', () => {
  const w = (h: number) => Number(lockup({ height: h }).match(/ width="([\d.]+)"/)![1]);
  it('width scales with height within a cut', () => {
    expect(w(60) / w(48)).toBeCloseTo(60 / 48, 1);
    expect(w(30) / w(24)).toBeCloseTo(30 / 24, 1);
  });
  it('is wider when taller', () => expect(w(48)).toBeGreaterThan(w(28)));
  it('escapes labels', () => {
    const s = lockup({ label: 'A "b" <c> & d' });
    expect(s).toContain('aria-label="A &quot;b&quot; &lt;c> &amp; d"');
    expect(s).not.toContain('<c>');
  });
});

describe('mark', () => {
  it('escapes labels and is hidden from AT without one', () => {
    expect(mark({ label: 'x"<y' })).toContain('aria-label="x&quot;&lt;y"');
    expect(mark()).toContain('aria-hidden="true"');
  });
  it('picks the cut from size', () => {
    expect(mark({ size: 64 })).toContain(`stroke-width="${CUTS.regular.ring}"`);
    expect(mark({ size: 16 })).toContain(`stroke-width="${CUTS.micro.ring}"`);
  });
});
