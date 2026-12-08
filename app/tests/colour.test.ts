import { describe, expect, it } from 'vitest';
import {
  contrast, darkenToContrast, dominantColours, fromOklab, hexToRgb, liftForDark,
  MIDNIGHT, pickDefault, relativeLuminance, rgbToHex, toOklab,
} from '../src/brand/colour';

const hue = (hex: string) => { const [, a, b] = toOklab(hexToRgb(hex)); return Math.atan2(b, a); };
const hueDiff = (x: string, y: string) => { const d = Math.abs(hue(x) - hue(y)); return Math.min(d, 2 * Math.PI - d); };

function buffer(parts: [string, number][]): Uint8ClampedArray {
  const total = parts.reduce((t, p) => t + p[1], 0);
  const px = new Uint8ClampedArray(total * 4);
  let o = 0;
  for (const [hex, n] of parts) {
    const [r, g, b] = hexToRgb(hex);
    for (let i = 0; i < n; i++, o += 4) { px[o] = r; px[o + 1] = g; px[o + 2] = b; px[o + 3] = 255; }
  }
  return px;
}

describe('basics', () => {
  it('round-trips hex and rgb', () => {
    expect(hexToRgb('#1A3FA0')).toEqual([26, 63, 160]);
    expect(hexToRgb('#fff')).toEqual([255, 255, 255]);
    expect(rgbToHex([26, 63, 160])).toBe('#1A3FA0');
    expect(rgbToHex([300, -4, 0.4])).toBe('#FF0000');
  });
  it('round-trips OKLab', () => {
    const back = rgbToHex(fromOklab(toOklab(hexToRgb('#AE8803'))));
    expect(back).toBe('#AE8803');
  });
  it('luminance bounds', () => {
    expect(relativeLuminance('#FFFFFF')).toBeCloseTo(1, 5);
    expect(relativeLuminance('#000000')).toBe(0);
  });
});

describe('brand contrast pairs', () => {
  it('ink on white is about 17.9', () => expect(contrast('#10162A', '#FFFFFF')).toBeCloseTo(17.9, 0));
  it('atlantic on white is about 9.2', () => expect(contrast('#1A3FA0', '#FFFFFF')).toBeCloseTo(9.2, 0));
  it('muted on white is 4.5 to 4.6', () => {
    const c = contrast('#6B7590', '#FFFFFF');
    expect(c).toBeGreaterThanOrEqual(4.5);
    expect(c).toBeLessThanOrEqual(4.6);
  });
  it('is symmetric', () => expect(contrast('#000', '#FFF')).toBeCloseTo(contrast('#FFF', '#000'), 10));
});

describe('darkenToContrast', () => {
  it('reaches 3:1 and keeps the hue', () => {
    for (const hex of ['#FFD400', '#7FD1AE', '#F4A6B7', '#B4D455']) {
      const out = darkenToContrast(hex);
      expect(contrast(out, '#FFFFFF')).toBeGreaterThanOrEqual(3);
      expect(hueDiff(hex, out)).toBeLessThan(0.25);
    }
  });
  it('leaves spec examples unchanged', () => {
    expect(darkenToContrast('#AE8803')).toBe('#AE8803');
    expect(darkenToContrast('#008CFF')).toBe('#008CFF');
  });
  it('honours another ratio', () => {
    expect(contrast(darkenToContrast('#FFD400', '#FFFFFF', 4.5), '#FFFFFF')).toBeGreaterThanOrEqual(4.5);
  });
});

describe('liftForDark', () => {
  it('reaches 4.5 on midnight', () => {
    for (const hex of ['#1A3FA0', '#344545', '#AE8803', '#0F2566']) {
      expect(contrast(liftForDark(hex), MIDNIGHT)).toBeGreaterThanOrEqual(4.5);
    }
  });
  it('leaves an already light colour alone', () => expect(liftForDark('#FFD400')).toBe('#FFD400'));
});

describe('dominantColours', () => {
  const red = '#C8321E', teal = '#1E8C8C';
  const px = buffer([['#FFFFFF', 6000], [red, 2500], [teal, 1500]]);
  const out = dominantColours(px);
  it('skips white and returns the two colours', () => {
    expect(out).toHaveLength(2);
    expect(out.some((h) => hueDiff(h, red) < 0.2)).toBe(true);
    expect(out.some((h) => hueDiff(h, teal) < 0.2)).toBe(true);
    expect(out).not.toContain('#FFFFFF');
    out.forEach((h) => expect(contrast(h, '#FFFFFF')).toBeGreaterThanOrEqual(3));
  });
  it('returns nothing for a blank bag and ignores transparent pixels', () => {
    expect(dominantColours(buffer([['#FFFFFF', 100]]))).toEqual([]);
    const t = buffer([[red, 100]]);
    for (let i = 3; i < t.length; i += 4) t[i] = 0;
    expect(dominantColours(t)).toEqual([]);
  });
  it('adds a deeper shade for a one-colour bag', () => {
    const one = dominantColours(buffer([['#FFFFFF', 500], [red, 500]]));
    expect(one).toHaveLength(2);
    expect(toOklab(hexToRgb(one[1]!))[0]).toBeLessThan(toOklab(hexToRgb(one[0]!))[0]);
  });
  it('caps at three colours', () => {
    const many = dominantColours(buffer([['#C8321E', 300], ['#1E8C8C', 300], ['#7A3FB0', 300], ['#B8860B', 300]]));
    expect(many.length).toBeLessThanOrEqual(3);
  });
});

describe('pickDefault', () => {
  it('prefers the most colourful over the first', () => {
    expect(pickDefault(['#344545', '#B18343', '#AE8803'])).toBe('#AE8803');
  });
  it('keeps the first when chroma is close, and handles empty', () => {
    expect(pickDefault(['#C8321E', '#C0301C'])).toBe('#C8321E');
    expect(pickDefault([])).toBeUndefined();
  });
});
